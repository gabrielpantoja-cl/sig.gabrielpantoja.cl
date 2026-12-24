import { enforce, corsHeaders, apiError } from '@/lib/security';
import { buildFilters } from '@/lib/filters';
import { getSql } from '@/lib/neon';
import { DESCARGAS_PAUSADAS } from '@/lib/descargas';
import { FUENTE_TRANSACCIONES, FUENTE_TRANSACCIONES_ASCII, LINK_TERMINOS } from '@/lib/fuente-datos';

/**
 * GET /api/export?format=csv|geojson — downloads the filtered set.
 *
 * CSV: UTF-8 with BOM + ';' separator so Excel (Spanish locale) opens it cleanly;
 * montos are raw numbers (no thousands formatting) so spreadsheets can compute.
 * GeoJSON: a FeatureCollection of Point features, consumable directly in QGIS,
 * with the source attribution in a top-level `fuente` member.
 *
 * Same 15 fields, same filters as /api/points — no PII ever. `X-Truncated: true`
 * when the set exceeded MAX_ROWS and was cut (narrow the filters).
 *
 * While `DESCARGAS_PAUSADAS` is on it answers 503 and never queries the database.
 */

const MAX_ROWS = 120000;
// Same 15 fields and names as `MapPoint` (/api/points); a test keeps them equal.
// The CTE filters on the unambiguous `referenciales` columns, then joins
// `conservadores` for the human-readable CBR name (both tables have `comuna`).
const COLUMNS = [
  'lat', 'lng', 'monto', 'montoUf', 'anio', 'comuna', 'predio', 'superficie', 'rol', 'destino',
  'fechaEscritura', 'fechaInscripcion', 'fojas', 'numero', 'conservador',
] as const;

function csvCell(value: unknown): string {
  if (value == null) return '';
  const s = String(value);
  // Quote when the value contains the separator, quotes or newlines.
  if (/[;"\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const headers = corsHeaders(req);
  if (DESCARGAS_PAUSADAS) {
    return apiError(503, 'UNAVAILABLE', 'Downloads are paused', 'export', {
      ...headers,
      'Cache-Control': 'no-store',
    });
  }

  try {
    const { searchParams } = new URL(req.url);
    const format = (searchParams.get('format') || 'csv').toLowerCase();
    const { where, params } = buildFilters(searchParams);
    const sql = getSql();

    // One extra row tells whether the LIMIT cut the result (X-Truncated).
    const fetched = (await sql.query(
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
         LIMIT ${MAX_ROWS + 1}
       )
       SELECT r.lat, r.lng, r.monto, r."montoUf", r.anio, r.comuna, r.predio, r.superficie,
              r.rol, r.destino, r."fechaEscritura", r."fechaInscripcion", r.fojas, r.numero,
              c.nombre AS conservador
       FROM r
       LEFT JOIN conservadores c ON c.id = r."conservadorId"`,
      params,
    )) as Record<string, unknown>[];
    const truncated = fetched.length > MAX_ROWS;
    const rows = truncated ? fetched.slice(0, MAX_ROWS) : fetched;
    const downloadHeaders = {
      ...headers,
      'X-Truncated': String(truncated),
      // Condiciones de uso y atribución obligatoria; el CSV no lleva filas extra.
      Link: LINK_TERMINOS,
      'X-Attribution': FUENTE_TRANSACCIONES_ASCII,
      'Access-Control-Expose-Headers': 'X-Truncated, Content-Disposition, Link, X-Attribution',
    };

    if (format === 'geojson') {
      const features = rows.map((r) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [Number(r.lng), Number(r.lat)],
        },
        properties: {
          monto: r.monto != null ? Number(r.monto) : null,
          montoUf: r.montoUf != null ? Number(r.montoUf) : null,
          anio: r.anio != null ? Number(r.anio) : null,
          comuna: r.comuna,
          predio: r.predio,
          superficie: r.superficie != null ? Number(r.superficie) : null,
          rol: r.rol,
          destino: r.destino,
          fechaEscritura: r.fechaEscritura ?? null,
          fechaInscripcion: r.fechaInscripcion ?? null,
          fojas: r.fojas ?? null,
          numero: r.numero != null ? Number(r.numero) : null,
          conservador: r.conservador ?? null,
        },
      }));
      // `fuente` es un miembro externo de GeoJSON (RFC 7946 § 6.1): los lectores lo ignoran.
      const fc = { type: 'FeatureCollection' as const, fuente: FUENTE_TRANSACCIONES, features };
      return new Response(JSON.stringify(fc), {
        headers: {
          ...downloadHeaders,
          'Content-Type': 'application/geo+json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="referenciales.geojson"',
        },
      });
    }

    // Default: CSV
    const BOM = '﻿';
    const head = COLUMNS.join(';');
    const body = rows
      .map((r) => COLUMNS.map((c) => csvCell(r[c])).join(';'))
      .join('\r\n');
    const csv = `${BOM}${head}\r\n${body}`;

    return new Response(csv, {
      headers: {
        ...downloadHeaders,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="referenciales.csv"',
      },
    });
  } catch (error) {
    console.error('Error exporting:', error);
    return apiError(500, 'INTERNAL', 'Failed to export', 'export', headers);
  }
}
