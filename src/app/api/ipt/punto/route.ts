import { enforce, corsHeaders } from '@/lib/security';
import { parseNumberTuple, readExactParams, validGeographicPoint } from '@/lib/arcgis-proxy';
import { esIptAmbito, type IptPoligono, type IptPuntoResult } from '@/lib/ipt';
import { arcGisJson, canonicalIpt, capasEn, iptProxyError, mapServerUrl, porServicio } from '@/lib/ipt-proxy';

const MAX_SERVICIOS = 5;
/** Semiancho del encuadre sintético de `identify`, en grados. */
const D = 0.001;

export const runtime = 'nodejs';

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: { ...corsHeaders(req), Vary: 'Origin' } });
}

/** `?ambito=comunal&punto=lng,lat` → zonas, riesgos y protecciones que contienen el punto. */
export async function GET(req: Request) {
  const blocked = enforce(req);
  if (blocked) return blocked;

  const input = readExactParams(new URL(req.url).searchParams, ['ambito', 'punto']);
  const punto = input ? parseNumberTuple(input.punto, 2) : null;
  if (!input || !punto || !esIptAmbito(input.ambito) || !validGeographicPoint(punto)) {
    return iptProxyError(req, 400, 'INVALID_REQUEST', 'identify');
  }
  const [lng, lat] = punto;

  const servicios = [
    ...porServicio(capasEn([lng, lat, lng, lat], input.ambito, ['zonificacion', 'riesgo', 'proteccion'])),
  ].slice(0, MAX_SERVICIOS);

  const respuestas = await Promise.all(
    servicios.map(async ([servicio, capas]): Promise<IptPoligono[] | null> => {
      const upstream = mapServerUrl(servicio, 'identify');
      upstream.search = new URLSearchParams({
        geometry: `${lng},${lat}`,
        geometryType: 'esriGeometryPoint',
        sr: '4326',
        layers: `all:${capas.map((c) => c.id).join(',')}`,
        // Sin tolerancia: con 2 px devolvía también la zona vecina.
        tolerance: '0',
        mapExtent: [lng - D, lat - D, lng + D, lat + D].join(','),
        imageDisplay: '400,400,96',
        returnGeometry: 'false',
        f: 'json',
      }).toString();
      const data = await arcGisJson<{ results?: Array<{ layerId?: number; attributes?: unknown }> }>(upstream);
      if (!Array.isArray(data?.results)) return null;
      return data.results.slice(0, 20).flatMap((r) => {
        const capa = capas.find((c) => c.id === r.layerId);
        return capa ? [canonicalIpt(capa, r.attributes)] : [];
      });
    }),
  );

  const incompleto = respuestas.some((r) => r === null);
  if (incompleto && respuestas.every((r) => r === null)) {
    return iptProxyError(req, 502, 'UPSTREAM_UNAVAILABLE', 'identify');
  }
  // La zonificación primero; luego lo que la restringe.
  const zonas = respuestas
    .flatMap((r) => r ?? [])
    .sort((a, b) => Number(a.tipo !== 'zonificacion') - Number(b.tipo !== 'zonificacion'));
  const body: IptPuntoResult = { zonas, incompleto };
  return Response.json(body, {
    headers: {
      ...corsHeaders(req),
      'Cache-Control': incompleto ? 'no-store' : 'public, s-maxage=3600',
      Vary: 'Origin',
    },
  });
}
