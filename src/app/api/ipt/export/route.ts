import { PNG } from 'pngjs';
import { enforce, corsHeaders } from '@/lib/security';
import {
  fetchArcGis,
  isPngBody,
  mediaType,
  parseNumberTuple,
  pngResponse,
  readExactParams,
  validGeographicExtent,
  validIntegerTuple,
} from '@/lib/arcgis-proxy';
import { esIptAmbito } from '@/lib/ipt';
import { capasEn, iptProxyError, mapServerUrl, porServicio } from '@/lib/ipt-proxy';
import { componerPng } from '@/lib/ipt-composicion';

const MAX_PNG_BYTES = 12 * 1024 * 1024;
/** Una vista en el borde de varias regiones cruza 2-3 servicios; más es abuso. */
const MAX_SERVICIOS = 5;

export const runtime = 'nodejs';

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: { ...corsHeaders(req), Vary: 'Origin' } });
}

export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;
  const invalid = () => iptProxyError(req, 400, 'INVALID_REQUEST', 'export');

  const input = readExactParams(new URL(req.url).searchParams, ['ambito', 'bbox', 'size']);
  const bbox = input ? parseNumberTuple(input.bbox, 4) : null;
  const size = input ? parseNumberTuple(input.size, 2) : null;
  if (!input || !bbox || !size || !esIptAmbito(input.ambito) || !validGeographicExtent(bbox) ||
      !validIntegerTuple(size, 2, 1, 2048)) {
    return invalid();
  }

  // Solo se dibuja la zonificación: riesgo y protección taparían las zonas y
  // se informan en la consulta por punto.
  const servicios = [...porServicio(capasEn(bbox, input.ambito, ['zonificacion']))];
  if (servicios.length === 0) {
    return new Response(null, {
      status: 204,
      headers: { ...corsHeaders(req), 'Cache-Control': 'public, s-maxage=300', Vary: 'Origin' },
    });
  }
  if (servicios.length > MAX_SERVICIOS) return invalid();

  const imagenes = await Promise.all(
    servicios.map(async ([servicio, capas]) => {
      const upstream = mapServerUrl(servicio, 'export');
      upstream.search = new URLSearchParams({
        bbox: bbox.join(','),
        bboxSR: '4326',
        imageSR: '3857',
        size: size.join(','),
        layers: `show:${capas.map((c) => c.id).join(',')}`,
        format: 'png32',
        transparent: 'true',
        f: 'image',
      }).toString();
      const { response, body, timedOut, bodyError } = await fetchArcGis(upstream, 'image/png', MAX_PNG_BYTES);
      return response?.ok && mediaType(response) === 'image/png' && !timedOut && !bodyError && isPngBody(body)
        ? body
        : null;
    }),
  );
  // Una imagen a medias haría parecer que ahí no hay plan regulador.
  const buenas = imagenes.filter((i): i is Uint8Array => i !== null);
  if (buenas.length !== imagenes.length) return iptProxyError(req, 502, 'UPSTREAM_UNAVAILABLE', 'export');

  if (buenas.length === 1) return pngResponse(req, buenas[0]);
  const decodificadas = buenas.map((b) => PNG.sync.read(Buffer.from(b)));
  const base = decodificadas[0];
  if (decodificadas.some((d) => d.width !== base.width || d.height !== base.height)) {
    return iptProxyError(req, 502, 'UPSTREAM_INVALID_RESPONSE', 'export');
  }
  componerPng(base.data, decodificadas.slice(1).map((d) => d.data));
  return pngResponse(req, PNG.sync.write(base));
}
