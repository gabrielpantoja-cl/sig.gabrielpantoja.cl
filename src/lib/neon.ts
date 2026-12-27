import 'server-only';
import { after } from 'next/server';
import { neon } from '@neondatabase/serverless';
import postgres from 'postgres';
import { consultarLectura, LecturaError } from '@/lib/lectura';

/**
 * Read-only access to the transactions and to the official layers.
 *
 * Transactions (`getSql`), in order:
 * - With `LECTURA_URL` + `LECTURA_KEY`: the read database (`lectura.ts`), then
 *   the copy. Neon is NOT in this chain, so it spends none of its quota.
 * - Without them: Neon (`NEON_DATABASE_URL`, role `web_readonly`), then the
 *   copy. Removing `LECTURA_URL` is the way back.
 *
 * The copy is `FALLBACK_DATABASE_URL`, a read-only role on a restored copy of
 * the same tables, whose `search_path` points at the copy's schema. It answers
 * when the first database is unavailable (network, auth, quota, timeout),
 * never for an error of the query itself (`isQueryError`).
 *
 * Official layers (`getSqlCapas`): the `capas.*` tables exist only in Neon, so
 * they have their own connection and no fallback.
 *
 * Each connection has its own cooldown (`Salud`): after an outage it is
 * skipped for `COOLDOWN_MS`, so a dead database does not add a failing
 * round-trip to every request. A timeout is weaker evidence (one heavy query
 * is not a dead database): that query moves on at once, but the cooldown
 * starts only at the second timeout in a row. A 429 cools for 30 s.
 *
 * The read database gets one immediate retry after a cut connection, a 502 or
 * a 503, and cools for 1 min only: the copy holds a smaller set, and one stray
 * cut used to serve it for 5 min (2026-12-27). For the same reason an answer
 * that came from the copy must not stay in the CDN: see `cacheDatos`.
 *
 * Each production instance also stamps, at most once per `MARK_EVERY_MS` each,
 * the two service events shown on `/estado`: «the copy was used»
 * (`public.marcar_uso_respaldo()`) and «the main database answered»
 * (`public.marcar_exito_principal()`) — SECURITY DEFINER functions that only
 * write a timestamp. Previews and local servers never stamp: they share that
 * record with production. The success stamp is fire-and-forget: it must never
 * slow down or fail a request already answered.
 *
 * All URLs are server-side only, never `NEXT_PUBLIC_`.
 */
export interface ReadOnlySql {
  query(text: string, params?: unknown[]): Promise<unknown[]>;
  /** `true` once a query of this object was answered by the copy instead of the read database. */
  copiaEnVezDeLectura?: boolean;
}

const COOLDOWN_MS = 5 * 60_000;
const COOLDOWN_429_MS = 30_000;
const COOLDOWN_LECTURA_MS = 60_000;
const REINTENTO_LECTURA_MS = 150;
/**
 * Per query, on the read database. The service waits up to 3 s for a free
 * connection and cuts the query itself at 5 s: a shorter deadline here (it was
 * 6 s) dropped answers that were about to arrive.
 */
const LECTURA_TIMEOUT_MS = 9_000;
/** Per query, on the official layers (polygon intersections). */
const CAPAS_TIMEOUT_MS = 10_000;

/** Per attempt, on the copy; a hung connection is replaced and tried once more. */
const COPIA_TIMEOUT_MS = 12_000;

/** Availability of one connection, as seen by this instance. */
class Salud {
  private caidaHasta = 0;
  private agotadas = 0;

  constructor(private readonly esperaMs = COOLDOWN_MS) {}

  disponible(): boolean {
    return Date.now() >= this.caidaHasta;
  }

  ok() {
    this.agotadas = 0;
  }

  falla(err: unknown, agotada: boolean) {
    if (agotada && ++this.agotadas < 2) return;
    this.agotadas = 0;
    const es429 = err instanceof LecturaError && err.status === 429;
    this.caidaHasta = Date.now() + (es429 ? COOLDOWN_429_MS : this.esperaMs);
  }
}

const saludLectura = new Salud(COOLDOWN_LECTURA_MS);
const saludNeon = new Salud();
const saludCapas = new Salud();

const MARK_EVERY_MS = 5 * 60_000;
let lastMark = 0;
let lastPrimaryMark = 0;

let fallbackClient: ReturnType<typeof postgres> | null = null;
let fallbackUrl: string | null = null;

function getFallback(url: string) {
  if (!fallbackClient || fallbackUrl !== url) {
    fallbackUrl = url;
    const opciones = {
      // Transaction pooler: no prepared statements, few connections per
      // serverless instance.
      prepare: false,
      max: 5,
      // One query at a time per connection. The driver pipelines up to 100 by
      // default; a query with parameters takes two round-trips, and the pooler
      // may hand the server connection over in between: the query then hung
      // forever (2026-12-27, about 1 in 8 requests). Missing from its types.
      max_pipeline: 0,
      idle_timeout: 20,
      connect_timeout: 10,
    };
    fallbackClient = postgres(url, opciones);
  }
  return fallbackClient;
}

/**
 * SQLSTATE classes that mean «this query is wrong», not «Neon is down»: bad
 * data (22), constraint (23), unsupported feature (0A), missing schema (3F),
 * syntax or missing relation/permission (42), program limit (54), and the
 * statement timeout (57014). Anything else, including errors without a code
 * (network, HTTP status), counts as an outage. A missing `capas.*` table once
 * sent every parcel report to the fallback for 5 minutes (2026-12-03).
 */
function isQueryError(err: unknown): boolean {
  // Request or response too large: the database is fine, this query is not.
  if (err instanceof LecturaError && err.status === 413) return true;
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code !== 'string') return false;
  return code === '57014' || /^(0A|22|23|3F|42|54)[0-9A-Z]{3}$/.test(code);
}

/** Only production stamps: previews and local servers share its record. */
function marcaServicio(): boolean {
  return process.env.VERCEL_ENV === 'production';
}

/**
 * The role defaults to read-only transactions; a stamp must write, so it needs
 * `begin`. That fails on the query client (`max_pipeline: 0` makes the driver
 * reject BEGIN, and the stamps were lost for 12 h on 2026-12-27): it goes on a
 * short-lived connection of its own, at most once per `MARK_EVERY_MS`.
 */
async function marcar(url: string, funcion: 'marcar_uso_respaldo' | 'marcar_exito_principal') {
  const client = postgres(url, { prepare: false, max: 1, connect_timeout: 10 });
  try {
    await client.begin('read write', (tx) => tx.unsafe(`select public.${funcion}()`));
  } finally {
    void client.end({ timeout: 5 }).catch(() => {});
  }
}

/** Never throws: the stamp is informative, the query is what matters. */
async function markFallbackInUse(url: string) {
  if (!marcaServicio()) return;
  const now = Date.now();
  if (now - lastMark < MARK_EVERY_MS) return;
  lastMark = now;
  // The next success stamps right away: one slow query must not leave
  // `/estado` saying «copy» until the interval passes.
  lastPrimaryMark = 0;
  try {
    await marcar(url, 'marcar_uso_respaldo');
  } catch (err) {
    console.warn(
      '[db] could not stamp fallback use:',
      err instanceof Error ? err.message.slice(0, 200) : 'unknown error',
    );
  }
}

/** Keeps the instance alive until `tarea` ends, without delaying the answer. */
function trasResponder(tarea: Promise<void>) {
  try {
    after(tarea);
  } catch {
    // Outside a request (tests, scripts): it just runs.
  }
}

/** Never throws, never awaited by the request: it was already answered. */
function markPrimaryOk(url: string) {
  if (!marcaServicio()) return;
  const now = Date.now();
  if (now - lastPrimaryMark < MARK_EVERY_MS) return;
  lastPrimaryMark = now;
  lastMark = 0;
  trasResponder(
    marcar(url, 'marcar_exito_principal').catch((err: unknown) => {
      console.warn('[db] could not stamp primary success:', describir(err));
    }),
  );
}

class CopiaColgada extends Error {}

async function intentarCopia(url: string, text: string, params: unknown[]): Promise<unknown[]> {
  const client = getFallback(url);
  trasResponder(markFallbackInUse(url));
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new CopiaColgada('the copy did not answer in time')), COPIA_TIMEOUT_MS);
  });
  try {
    const rows = await Promise.race([
      client.unsafe(text, params as postgres.ParameterOrJSON<never>[]),
      plazo,
    ]);
    return Array.from(rows) as unknown[];
  } catch (err) {
    if (err instanceof CopiaColgada && fallbackClient === client) {
      // New queries get a new client; the ones still running here have 5 s to finish.
      fallbackClient = null;
      void client.end({ timeout: 5 }).catch(() => {});
    }
    throw err;
  } finally {
    clearTimeout(reloj);
  }
}

async function queryFallback(url: string, text: string, params: unknown[]) {
  try {
    return await intentarCopia(url, text, params);
  } catch (err) {
    if (!(err instanceof CopiaColgada)) throw err;
    console.warn('[db] the copy hung, retrying on a new connection');
    return intentarCopia(url, text, params);
  }
}

function describir(err: unknown): string {
  // Only the error class/message: never the query params or rows.
  return err instanceof Error ? err.message.slice(0, 200) : 'unknown error';
}

type Consulta = (text: string, params: unknown[]) => Promise<unknown[]>;

/** Runs `consulta` with a deadline and records the outcome in `salud`. */
async function conPlazo(
  salud: Salud,
  plazoMs: number,
  consulta: (signal: AbortSignal) => Promise<unknown[]>,
): Promise<unknown[]> {
  const signal = AbortSignal.timeout(plazoMs);
  try {
    const rows = await consulta(signal);
    salud.ok();
    return rows;
  } catch (err) {
    if (isQueryError(err)) salud.ok();
    // 504: the read database cut the query itself. 503: it had no free
    // connection. Both mean «busy», like our own deadline, not «down».
    else salud.falla(err, signal.aborted || (err instanceof LecturaError && (err.status === 503 || err.status === 504)));
    throw err;
  }
}

/** A cut connection, or a gateway/pool that had no room: worth one more try. */
function esPasajera(err: unknown): boolean {
  if (err instanceof LecturaError) return err.status === 502 || err.status === 503;
  return err instanceof TypeError;
}

/** Both attempts share the same deadline (`signal`). */
async function consultarConReintento(
  lectura: { url: string; key: string },
  text: string,
  params: unknown[],
  signal: AbortSignal,
): Promise<unknown[]> {
  try {
    return await consultarLectura(lectura, text, params, signal);
  } catch (err) {
    if (signal.aborted || !esPasajera(err)) throw err;
    console.warn('[db] read database, retrying:', describir(err));
    await new Promise((r) => setTimeout(r, REINTENTO_LECTURA_MS));
    return consultarLectura(lectura, text, params, signal);
  }
}

/** `null` unless both variables are set: half a configuration is not used. */
function configLectura(): { url: string; key: string } | null {
  const url = process.env.LECTURA_URL?.trim();
  const key = process.env.LECTURA_KEY?.trim();
  if (url && !key) console.error('[db] LECTURA_URL is set without LECTURA_KEY: ignored');
  return url && key ? { url, key } : null;
}

/** First database for the transactions, with its name for the logs. */
function principal(): { nombre: string; salud: Salud; consulta: Consulta } | null {
  const lectura = configLectura();
  if (lectura) {
    return {
      nombre: 'read database',
      salud: saludLectura,
      consulta: (text, params) =>
        conPlazo(saludLectura, LECTURA_TIMEOUT_MS, (signal) =>
          consultarConReintento(lectura, text, params, signal),
        ),
    };
  }
  const url = process.env.NEON_DATABASE_URL;
  if (!url) return null;
  return {
    nombre: 'Neon',
    salud: saludNeon,
    consulta: async (text, params) => {
      try {
        return (await neon(url).query(text, params)) as unknown[];
      } catch (err) {
        if (!isQueryError(err)) saludNeon.falla(err, false);
        throw err;
      }
    },
  };
}

/** Transactions: `referenciales_todas` and its companion views, `conservadores`. */
export function getSql(): ReadOnlySql {
  const primera = principal();
  const copia = process.env.FALLBACK_DATABASE_URL;
  if (!primera && !copia) {
    throw new Error('No database is configured for the transactions');
  }

  const sql: ReadOnlySql = {
    async query(text, params = []) {
      if (primera && (!copia || primera.salud.disponible())) {
        try {
          const rows = await primera.consulta(text, params);
          if (copia) markPrimaryOk(copia);
          return rows;
        } catch (err) {
          if (!copia || isQueryError(err)) throw err;
          console.warn(`[db] ${primera.nombre} failed, using the copy:`, describir(err));
        }
      }
      if (primera?.salud === saludLectura) sql.copiaEnVezDeLectura = true;
      return queryFallback(copia as string, text, params);
    },
  };
  return sql;
}

/**
 * `Cache-Control` for an answer built with `sql`. The copy holds an older and
 * smaller set than the read database, and the CDN key (`ds`) does not say which
 * one answered: kept for a day, one stray failure would mix both sets.
 */
export function cacheDatos(sql: ReadOnlySql): string {
  return sql.copiaEnVezDeLectura ? 's-maxage=30' : 's-maxage=3600, stale-while-revalidate=86400';
}

/**
 * Official layers (`capas.*`): only in Neon, no fallback. An outage throws an
 * error without a «missing table» code, so a missing layer (42P01) always
 * means that it was never loaded.
 */
export function getSqlCapas(): ReadOnlySql {
  return {
    async query(text, params = []) {
      const url = process.env.NEON_DATABASE_URL;
      if (!url) throw new Error('NEON_DATABASE_URL is not configured');
      if (!saludCapas.disponible()) throw new Error('official layers unavailable, waiting to retry');
      return conPlazo(
        saludCapas,
        CAPAS_TIMEOUT_MS,
        async (signal) =>
          (await neon(url).query(text, params, { fetchOptions: { signal } })) as unknown[],
      );
    },
  };
}
