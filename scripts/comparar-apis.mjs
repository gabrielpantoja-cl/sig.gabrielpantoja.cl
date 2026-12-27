#!/usr/bin/env node
/**
 * Compara `/api/stats` y `/api/facets` de un despliegue con la base de lectura
 * consultada directo: 10 combinaciones de filtros, con totales y medianas.
 *
 * El SQL de aquí está escrito aparte a propósito: si reutilizara `buildFilters`,
 * un error en los filtros saldría igual en ambos lados y no se vería.
 *
 * Uso (las credenciales van solo por el entorno; nunca se imprimen):
 *   LECTURA_URL=… LECTURA_KEY=… node scripts/comparar-apis.mjs <URL del despliegue>
 *   VERCEL_BYPASS=…  opcional: si el despliegue está protegido.
 *
 * Termina con código 1 si algo difiere o no respondió. Informa los 429 y 504 de
 * cada lado. Un 429 del despliegue puede ser nuestro propio cupo (60/min por IP).
 */
import { pathToFileURL } from 'node:url';

const FECHA = 'COALESCE(fechaescritura, "fechaInscripcion")';

/** [nombre, query de la API, condición SQL, parámetros] */
export const CASOS = [
  ['sin filtros', '', 'true', []],
  ['comuna', 'comuna=Valdivia', 'comuna = $1', ['Valdivia']],
  ['comuna con tilde', 'comuna=Pucón', 'comuna = $1', ['Pucón']],
  ['años', 'anio_min=2020&anio_max=2023', `EXTRACT(YEAR FROM ${FECHA}) BETWEEN $1 AND $2`, [2020, 2023]],
  ['fechas exactas', 'fecha_desde=2024-03-01&fecha_hasta=2024-03-31', `${FECHA} BETWEEN $1::date AND $2::date`, ['2024-03-01', '2024-03-31']],
  ['un destino', 'destinos=A', 'destino = $1', ['A']],
  ['varios destinos', 'destinos=L,Z', 'destino = ANY($1::text[])', [['L', 'Z']]],
  ['rango UF', 'uf_min=1000&uf_max=3000', '"montoUf" BETWEEN $1 AND $2', [1000, 3000]],
  ['superficie', 'sup_min=5000', '"superficieTerreno" >= $1', [5000]],
  ['combinado', 'comuna=Temuco&destinos=H&anio_min=2022&uf_max=5000', `comuna = $1 AND destino = $2 AND EXTRACT(YEAR FROM ${FECHA}) >= $3 AND "montoUf" <= $4`, ['Temuco', 'H', 2022, 5000]],
];

export const CAMPOS = ['count', 'count_uf', 'count_monto', 'count_uf_m2', 'mediana_uf', 'mediana', 'uf_m2_mediana'];

const SQL = (cond) => `SELECT count(*)::int AS count,
  count("montoUf")::int AS count_uf, count(monto)::int AS count_monto,
  count(*) FILTER (WHERE "montoUf" IS NOT NULL AND "superficieTerreno" > 0)::int AS count_uf_m2,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY "montoUf")::float8 AS mediana_uf,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY monto)::float8 AS mediana,
  (percentile_cont(0.5) WITHIN GROUP (ORDER BY "montoUf" / nullif("superficieTerreno", 0))
    FILTER (WHERE "montoUf" IS NOT NULL AND "superficieTerreno" > 0))::float8 AS uf_m2_mediana
 FROM referenciales_todas WHERE lat IS NOT NULL AND lng IS NOT NULL AND ${cond}`;

/** Campos que difieren; las medianas admiten el error de coma flotante. */
export function diferencias(api, base) {
  return CAMPOS.filter((c) => {
    const [a, b] = [api[c] ?? null, base[c] ?? null];
    if (a === null || b === null) return a !== b;
    return Math.abs(Number(a) - Number(b)) > 1e-9 * Math.max(1, Math.abs(Number(b)));
  });
}

async function pedir(url, init) {
  const t = performance.now();
  const r = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(20_000) }).catch((e) => ({ status: e.name }));
  const cuerpo = r.status === 200 ? await r.json().catch(() => null) : null;
  return { status: r.status, ms: Math.round(performance.now() - t), cuerpo };
}

async function main() {
  const sitio = process.argv[2]?.replace(/\/$/, '');
  const { LECTURA_URL: url, LECTURA_KEY: key, VERCEL_BYPASS: bypass } = process.env;
  if (!sitio || !url || !key) {
    console.error('Uso: LECTURA_URL=… LECTURA_KEY=… node scripts/comparar-apis.mjs <URL del despliegue>');
    process.exit(2);
  }
  const headers = bypass ? { 'x-vercel-protection-bypass': bypass } : {};
  // Token propio: ninguna respuesta sale de la caché de la CDN.
  const ds = `comparar${Date.now()}`;
  const api = (ruta, qs) => pedir(`${sitio}${ruta}?${qs}${qs ? '&' : ''}ds=${ds}`, { headers });
  const base = async (text, params) => {
    const r = await pedir(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, params }),
    });
    const fila = r.cuerpo?.rows?.[0];
    return { ...r, fila: fila && Object.fromEntries(r.cuerpo.fields.map((f, i) => [f.name, fila[i]])) };
  };

  const estados = { api: {}, base: {} };
  const anotar = (lado, s) => (estados[lado][s] = (estados[lado][s] ?? 0) + 1);
  let malos = 0;
  for (const [nombre, qs, cond, params] of CASOS) {
    const [a, b] = await Promise.all([api('/api/stats', encodeURI(qs)), base(SQL(cond), params)]);
    anotar('api', a.status);
    anotar('base', b.status);
    const dif = a.cuerpo && b.fila ? diferencias(a.cuerpo, b.fila) : ['sin respuesta'];
    if (dif.length) malos++;
    console.log(`${dif.length ? 'DIFIERE' : 'igual  '}  ${nombre.padEnd(17)} n=${b.fila?.count ?? '—'}  api ${a.status} ${a.ms} ms · base ${b.status} ${b.ms} ms`);
    for (const c of dif) if (CAMPOS.includes(c)) console.log(`         ${c}: api ${a.cuerpo[c]} · base ${b.fila[c]}`);
  }

  const [f, c] = await Promise.all([
    api('/api/facets', ''),
    base('SELECT count(DISTINCT comuna)::int AS n FROM referenciales_todas WHERE comuna IS NOT NULL AND lat IS NOT NULL AND lng IS NOT NULL', []),
  ]);
  anotar('api', f.status);
  anotar('base', c.status);
  const comunas = f.cuerpo?.comunas?.length;
  const okFacets = comunas !== undefined && comunas === Number(c.fila?.n);
  if (!okFacets) malos++;
  console.log(`${okFacets ? 'igual  ' : 'DIFIERE'}  facets: comunas   api ${comunas ?? '—'} · base ${c.fila?.n ?? '—'}  (${f.ms} ms)`);
  console.log('Estados HTTP:', JSON.stringify(estados), `· 429: ${(estados.api[429] ?? 0) + (estados.base[429] ?? 0)} · 504: ${(estados.api[504] ?? 0) + (estados.base[504] ?? 0)}`);
  process.exit(malos ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
