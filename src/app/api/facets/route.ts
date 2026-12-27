import { enforce, corsHeaders, apiError } from '@/lib/security';
import { cacheDatos, getSql } from '@/lib/neon';

/**
 * GET /api/facets — values needed to populate the filter UI: the list of
 * comunas, the available ranges for year and monto, and the transaction count
 * per comuna and year (~7 KB) that feeds the year filter, and per comuna and
 * SII destino (~15 KB, 1.2k pairs) that feeds the destino filter. Fetched once on load;
 * cached aggressively at the edge since it changes at most daily.
 */

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const headers = corsHeaders(req);

  try {
    const sql = getSql();

    // One pass over the table instead of one per facet: on a cold cache those
    // four scans, times the visits arriving together, saturated the database.
    // `ubicada` is the row set of `buildFilters` without filters, so a bar of
    // the histogram and the filtered count agree.
    const rows = (await sql.query(
      `SELECT comuna, anio, destino,
              count(*) FILTER (WHERE ubicada)::int AS n,
              (min(monto) FILTER (WHERE ubicada))::float8 AS min_monto,
              (max(monto) FILTER (WHERE ubicada))::float8 AS max_monto
       FROM (SELECT comuna, destino, monto,
                    EXTRACT(YEAR FROM COALESCE(fechaescritura, "fechaInscripcion"))::int AS anio,
                    (lat IS NOT NULL AND lng IS NOT NULL) AS ubicada
             FROM referenciales_todas) t
       GROUP BY comuna, anio, destino`,
    )) as Record<string, unknown>[];

    const comunas = new Set<string>();
    const anios: Record<string, Record<string, number>> = {};
    const destinos: Record<string, Record<string, number>> = {};
    let minAnio = Infinity;
    let maxAnio = -Infinity;
    let minMonto = Infinity;
    let maxMonto = -Infinity;
    for (const row of rows) {
      const comuna = typeof row.comuna === 'string' ? row.comuna : '';
      if (comuna) comunas.add(comuna);
      const n = Number(row.n);
      if (!(n > 0)) continue;
      if (row.min_monto != null) minMonto = Math.min(minMonto, Number(row.min_monto));
      if (row.max_monto != null) maxMonto = Math.max(maxMonto, Number(row.max_monto));
      if (row.anio != null) {
        const anio = Number(row.anio);
        minAnio = Math.min(minAnio, anio);
        maxAnio = Math.max(maxAnio, anio);
        if (comuna) {
          const porAnio = (anios[comuna] ??= {});
          porAnio[anio] = (porAnio[anio] ?? 0) + n;
        }
      }
      // Rows without a destino cannot be selected by the filter: not offered.
      if (comuna && typeof row.destino === 'string' && /^[A-Z]$/.test(row.destino)) {
        const porDestino = (destinos[comuna] ??= {});
        porDestino[row.destino] = (porDestino[row.destino] ?? 0) + n;
      }
    }

    const facets = {
      comunas: [...comunas].sort((a, b) => a.localeCompare(b, 'es')),
      minAnio: Number.isFinite(minAnio) ? minAnio : 2015,
      maxAnio: Number.isFinite(maxAnio) ? maxAnio : new Date().getFullYear(),
      anios,
      destinos,
      minMonto: Number.isFinite(minMonto) ? minMonto : 0,
      maxMonto: Number.isFinite(maxMonto) ? maxMonto : 0,
    };

    return Response.json(facets, {
      headers: {
        ...headers,
        'Cache-Control': cacheDatos(sql),
      },
    });
  } catch (error) {
    console.error('Error fetching facets:', error);
    return apiError(500, 'INTERNAL', 'Failed to fetch facets', 'facets', headers);
  }
}
