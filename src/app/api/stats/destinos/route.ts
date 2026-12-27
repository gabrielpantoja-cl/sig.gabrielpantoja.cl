import { enforce, corsHeaders, apiError } from '@/lib/security';
import { buildFilters } from '@/lib/filters';
import { cacheDatos, getSql } from '@/lib/neon';
import type { StatsDestino } from '@/lib/types';

/**
 * GET /api/stats/destinos — medianas por destino sobre el mismo conjunto filtrado
 * que /api/stats. Va aparte porque son cuatro medianas por grupo: sin filtros
 * tarda varias veces más, y las cifras generales no deben esperarla.
 *
 * Los departamentos comparten el código `H` con las casas: se separan por
 * `coord_tipo = 'edificio'`. El valor por m² de TERRENO no describe una unidad de
 * un edificio, ni una bodega o un estacionamiento: casi ninguno trae terreno, y el
 * que lo trae es el del lote. Esos grupos usan la superficie construida y
 * `base_m2` lo dice. Ver docs/estadisticas.md.
 */
const EN_EDIFICIO = `coalesce(coord_tipo = 'edificio', false)`;
const CONSTRUIDA = `(${EN_EDIFICIO} OR destino IN ('L', 'Z'))`;
const SUP_BASE = `nullif(CASE WHEN ${CONSTRUIDA} THEN "superficieConstruida" ELSE "superficieTerreno" END, 0)`;
const mediana = (expr: string) => `(percentile_cont(0.5) WITHIN GROUP (ORDER BY ${expr}))::float8`;

const num = (v: unknown): number | null => (v != null ? Number(v) : null);

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const headers = corsHeaders(req);

  try {
    const { where, params } = buildFilters(new URL(req.url).searchParams);
    const sql = getSql();
    const rows = (await sql.query(
      `SELECT destino, en_edificio, bool_or(construida) AS construida,
         count(*)::int AS n,
         count("montoUf")::int AS n_uf, ${mediana('"montoUf"')} AS mediana_uf,
         count(monto)::int AS n_monto, ${mediana('monto')} AS mediana,
         count("montoUf" / sup)::int AS n_uf_m2, ${mediana('"montoUf" / sup')} AS uf_m2_mediana,
         count(monto / sup)::int AS n_precio_m2, ${mediana('monto / sup')} AS precio_m2_mediana
       FROM (SELECT destino, monto::float8 AS monto, "montoUf",
                    ${EN_EDIFICIO} AS en_edificio,
                    coalesce(${CONSTRUIDA}, false) AS construida,
                    ${SUP_BASE} AS sup
             FROM referenciales_todas
             WHERE ${where}) t
       GROUP BY destino, en_edificio
       ORDER BY n DESC, destino`,
      params,
    )) as Record<string, unknown>[];

    const grupos: StatsDestino[] = rows.map((g) => ({
      destino: typeof g.destino === 'string' ? g.destino : null,
      en_edificio: g.en_edificio === true,
      base_m2: g.construida === true ? 'construida' : 'terreno',
      n: Number(g.n ?? 0),
      n_uf: Number(g.n_uf ?? 0),
      mediana_uf: num(g.mediana_uf),
      n_monto: Number(g.n_monto ?? 0),
      mediana: num(g.mediana),
      n_uf_m2: Number(g.n_uf_m2 ?? 0),
      uf_m2_mediana: num(g.uf_m2_mediana),
      n_precio_m2: Number(g.n_precio_m2 ?? 0),
      precio_m2_mediana: num(g.precio_m2_mediana),
    }));

    return Response.json(
      { grupos },
      { headers: { ...headers, 'Cache-Control': cacheDatos(sql) } },
    );
  } catch (error) {
    console.error('Error fetching stats by destino:', error);
    return apiError(500, 'INTERNAL', 'Failed to fetch stats', 'stats-destinos', headers);
  }
}
