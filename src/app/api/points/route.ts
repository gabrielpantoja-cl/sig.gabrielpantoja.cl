import { enforce, corsHeaders, apiError } from '@/lib/security';
import { buildFilters, parsePartition, partitionCondition } from '@/lib/filters';
import { getSql } from '@/lib/neon';

/**
 * GET /api/points — geolocated CBR transactions for the map, filtered server-side.
 *
 * Returns ONLY the privacy-safe slice (lat, lng, monto, montoUf, anio, comuna, predio,
 * superficie, rol). PII columns (comprador, vendedor, rut, user_id,
 * observaciones) are never selected.
 *
 * CONTRACT: `db/exportar-puntos.sql` publishes this same unfiltered set as a
 * static file, which the map reads first (`src/lib/points-snapshot.ts`).
 * Changing a column here means changing it there too.
 *
 * Optional `part`/`parts` (e.g. `part=0&parts=8`) return one disjoint slice of
 * the same result, so each response stays under the CDN's cacheable size
 * (see `parsePartition`). Without them the route answers the whole set.
 */

// Upper bound against runaway payloads. The frontend clusters, so it can handle
// the full geolocated dataset (~86k); narrower filters return far fewer rows.
const MAX_POINTS = 120000;

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const headers = corsHeaders(req);

  try {
    const { searchParams } = new URL(req.url);
    const { where: filtersWhere, params } = buildFilters(searchParams);
    const partition = parsePartition(searchParams);
    const where = partition ? `${filtersWhere} AND ${partitionCondition(partition)}` : filtersWhere;
    const sql = getSql();

    // Filter referenciales inside a CTE (where the unqualified filter columns are
    // unambiguous), then LEFT JOIN conservadores for the human-readable CBR name.
    // Both tables have a `comuna` column, so a direct join would be ambiguous.
    // Both legal dates are serialized as PostgreSQL date text so JavaScript
    // never applies a timezone conversion to a calendar date.
    const rows = (await sql.query(
      `WITH r AS (
         SELECT lat, lng, monto, "montoUf", anio, comuna, predio,
                "superficieTerreno" AS superficie, rol, destino,
                fechaescritura::text AS "fechaEscritura",
                "fechaInscripcion"::text AS "fechaInscripcion",
                fojas, numero, "conservadorId"
         FROM referenciales_todas
         WHERE ${where}
         ORDER BY COALESCE(fechaescritura, "fechaInscripcion") DESC NULLS LAST,
                  anio DESC NULLS LAST
         LIMIT ${MAX_POINTS + 1}
       )
       SELECT r.lat, r.lng, r.monto, r."montoUf", r.anio, r.comuna, r.predio, r.superficie,
              r.rol, r.destino, r."fechaEscritura", r."fechaInscripcion", r.fojas, r.numero,
              c.nombre AS conservador
       FROM r
       LEFT JOIN conservadores c ON c.id = r."conservadorId"`,
      params,
    )) as Record<string, unknown>[];

    // One extra row tells whether the LIMIT cut the result (X-Truncated).
    const truncated = rows.length > MAX_POINTS;
    const points = (truncated ? rows.slice(0, MAX_POINTS) : rows).map((r) => ({
      lat: Number(r.lat),
      lng: Number(r.lng),
      monto: r.monto != null ? Number(r.monto) : null,
      montoUf: r.montoUf != null ? Number(r.montoUf) : null,
      anio: r.anio != null ? Number(r.anio) : null,
      comuna: r.comuna,
      predio: r.predio,
      superficie: r.superficie != null ? Number(r.superficie) : null,
      rol: r.rol,
      destino: r.destino,
      fechaEscritura: typeof r.fechaEscritura === 'string' ? r.fechaEscritura : null,
      fechaInscripcion: typeof r.fechaInscripcion === 'string' ? r.fechaInscripcion : null,
      fojas: r.fojas,
      numero: r.numero != null ? Number(r.numero) : null,
      conservador: r.conservador,
    }));

    // Serialización manual para exponer el tamaño real (descomprimido) del
    // payload: la CDN comprime la respuesta y Content-Length pasa a ser el
    // tamaño gzip, inútil para la barra de progreso del cliente.
    const body = JSON.stringify(points);
    return new Response(body, {
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'X-Total-Bytes': String(Buffer.byteLength(body)),
        'X-Truncated': String(truncated),
        'Access-Control-Expose-Headers': 'X-Total-Bytes, X-Truncated',
        'Cache-Control': 's-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    console.error('Error fetching points:', error);
    return apiError(500, 'INTERNAL', 'Failed to fetch points', 'points', headers);
  }
}
