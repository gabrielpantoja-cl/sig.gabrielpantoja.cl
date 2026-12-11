import { FUENTE_TRANSACCIONES } from '@/lib/fuente-datos';
import { enforce, corsHeaders, apiError } from '@/lib/security';
import { getSql } from '@/lib/neon';
import { parseTilesManifest, TILES_URL } from '@/lib/transacciones-manifest';
import {
  DATASET_MAX_AGE_S,
  datasetToken,
  type DatasetVersion,
} from '@/lib/dataset';

/**
 * GET /api/dataset — huella del conjunto de transacciones publicado.
 *
 * Es la pieza que destraba la caché de las rutas de datos sin renunciar a
 * ella: el cliente pide esta respuesta de ~80 bytes, la adjunta como
 * `?ds=<token>` al resto de las rutas y, cuando se publica un conjunto nuevo,
 * el token cambia y esas rutas pasan solas a una clave de caché nueva. Ver
 * `lib/dataset.ts`.
 *
 * Desde G4 el conjunto es la vista `referenciales_todas` (curadas + SII) y el
 * token es el de la publicación de teselas vigente (`tiles.json`): no despierta
 * Neon y calza con lo que el mapa dibuja. Si `tiles.json` no responde, se
 * consulta la vista (conteo + última escritura sobre las curadas).
 */

async function desdeTeselas(): Promise<{ token: string; count: number; updated: string | null } | null> {
  try {
    const r = await fetch(TILES_URL, { next: { revalidate: DATASET_MAX_AGE_S } });
    if (!r.ok) return null;
    const raw = (await r.json()) as Record<string, unknown>;
    const m = parseTilesManifest(raw);
    if (!m) return null;
    const gen = typeof raw.generatedAt === 'string' ? toIso(raw.generatedAt) : null;
    return { token: m.token, count: m.count, updated: gen };
  } catch {
    return null;
  }
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

/** `timestamp without time zone` llega como Date; defensivo ante texto. */
function toIso(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'string') {
    const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const headers = corsHeaders(req);

  try {
    const publicado = await desdeTeselas();
    let token: string;
    let count: number;
    let updated: string | null;
    if (publicado) {
      ({ token, count, updated } = publicado);
    } else {
      const sql = getSql();
      // Mismo recorte que `buildFilters` sin filtros: solo lo que el mapa dibuja.
      const rows = (await sql.query(
        `SELECT (SELECT count(*)::int FROM referenciales_todas
                  WHERE lat IS NOT NULL AND lng IS NOT NULL) AS n,
                max("updatedAt") AS updated,
                max("createdAt") AS created
         FROM referenciales`,
      )) as Record<string, unknown>[];
      const row = rows[0] ?? {};
      count = Number(row.n ?? 0);
      // Un ETL que inserta sin tocar `updatedAt` deja `createdAt` como única
      // señal; se toma la más reciente de las dos.
      const updatedAt = toIso(row.updated);
      const createdAt = toIso(row.created);
      updated = !updatedAt ? createdAt
        : !createdAt ? updatedAt
        : (updatedAt > createdAt ? updatedAt : createdAt);
      token = datasetToken(count, updated);
    }

    const body: DatasetVersion = {
      token,
      count,
      updated,
      fuente: FUENTE_TRANSACCIONES,
    };

    return Response.json(body, {
      headers: {
        ...headers,
        'Cache-Control': `s-maxage=${DATASET_MAX_AGE_S}`,
      },
    });
  } catch (error) {
    console.error('Error fetching dataset version:', error);
    return apiError(500, 'INTERNAL', 'Failed to fetch dataset version', 'dataset', headers);
  }
}
