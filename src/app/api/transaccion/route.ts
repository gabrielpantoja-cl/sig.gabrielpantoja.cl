import { enforce, corsHeaders, apiError } from '@/lib/security';
import { cacheDatos, getSql } from '@/lib/neon';

/**
 * GET /api/transaccion?id=<uuid | s-<n>> — complemento de la ficha de un punto
 * de las teselas: la nota pública de corrección y, en una venta del SII de
 * varios ROL, los ROL secundarios. El resto de la ficha ya viene en la tesela.
 *
 * Ruta interna (fuera del contrato congelado de `docs/openapi.yaml`).
 * Privacidad: lee dos vistas hechas para esto. `referenciales_notas` entrega la
 * nota pública de una corrección (auditada al escribirla), nunca las
 * `observaciones` de una curada; `referenciales_secundarios`, los ROL de una
 * venta conjunta. Nada de comprador, vendedor, RUT ni userId.
 * Solo responde por filas publicadas: una retirada da 404. La copia no tiene las
 * ventas del SII: si contestó ella, su ausencia no dice nada y se responde 503.
 */

const UUID = /^[0-9a-fA-F-]{8,64}$/;
const SII = /^s-(\d{1,10})$/;

export type FichaTransaccion = {
  id: string;
  nota: string | null;
  secundarios: { rol: string; destino: string | null; superficieTerreno: number | null }[];
};

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const headers = corsHeaders(req);

  const id = new URL(req.url).searchParams.get('id') ?? '';
  const sii = SII.exec(id);
  if (!sii && !UUID.test(id)) {
    return apiError(400, 'BAD_REQUEST', 'id inválido', 'transaccion', headers);
  }

  try {
    const sql = getSql();
    // `referenciales_notas` solo trae filas publicadas (sale de la vista del
    // universo), así una ficha nunca muestra algo retirado: sin fila → 404.
    const rows = (await sql.query(
      `SELECT n.id, n.nota,
              (SELECT coalesce(json_agg(json_build_object(
                        'rol', s.rol, 'destino', s.destino, 'superficieTerreno', s."superficieTerreno")
                        ORDER BY s.rol), '[]')
                 FROM referenciales_secundarios s
                WHERE s.id = n.id) AS secundarios
       FROM referenciales_notas n
       WHERE n.id = $1`,
      [sii ? `s-${sii[1]}` : id],
    )) as Record<string, unknown>[];

    const r = rows[0];
    if (!r && sii && sql.copiaEnVezDeLectura) {
      return apiError(503, 'UNAVAILABLE', 'Temporarily unavailable, try again later', 'transaccion', {
        ...headers,
        'Cache-Control': 'no-store',
      });
    }
    if (!r) {
      return Response.json(
        { error: { code: 'NOT_FOUND', message: 'transacción no publicada', service: 'transaccion', operation: 'GET' } },
        { status: 404, headers: { ...headers, 'Cache-Control': 's-maxage=300' } },
      );
    }
    const body: FichaTransaccion = {
      id: String(r.id),
      nota: typeof r.nota === 'string' ? r.nota : null,
      secundarios: Array.isArray(r.secundarios) ? (r.secundarios as FichaTransaccion['secundarios']) : [],
    };
    return Response.json(body, {
      headers: { ...headers, 'Cache-Control': cacheDatos(sql) },
    });
  } catch (error) {
    console.error('Error fetching transaccion:', error);
    return apiError(500, 'INTERNAL', 'Failed to fetch transaccion', 'transaccion', headers);
  }
}
