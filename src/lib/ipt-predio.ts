import 'server-only';
import { arcGisJson, canonicalIpt, capasEn, type IptCapa } from '@/lib/ipt-proxy';
import { IPT_AMBITOS, type IptPoligono } from '@/lib/ipt';
import { lotesTeoricos } from '@/lib/ipt-normas';
import type { ZonaPredio, ZonificacionPredio } from '@/lib/analisis-predio';

/**
 * Zonificación de la ficha del predio. No hay copia en la base: se piden al
 * MINVU los polígonos que tocan el RECTÁNGULO del predio (nunca el polígono
 * mismo) y PostGIS calcula la intersección. Si un servicio falla, la sección
 * entera falla: una lista parcial se leería como «no hay más zonas».
 */

const BASE = 'https://geoide.minvu.cl/server/rest/services/IPT';
const MAX_POLIGONOS = 500;
/** Un predio que cruza más subcapas que esto no es un predio. */
const MAX_CAPAS = 16;

type Geometria = { type: string; coordinates: unknown };

export interface PoligonoIpt {
  geometria: Geometria;
  zona: IptPoligono;
}

export function rectangulo(geometry: { type: string; coordinates: unknown }): number[] {
  let [west, south, east, north] = [180, 90, -180, -90];
  const visitar = (v: unknown): void => {
    if (!Array.isArray(v)) return;
    if (typeof v[0] === 'number') {
      const [lng, lat] = v as number[];
      west = Math.min(west, lng);
      east = Math.max(east, lng);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    } else v.forEach(visitar);
  };
  visitar(geometry.coordinates);
  return [west, south, east, north];
}

async function consultarCapa(capa: IptCapa, bbox: number[]): Promise<PoligonoIpt[]> {
  const url = new URL(`${BASE}/${encodeURIComponent(capa.servicio)}/FeatureServer/${capa.id}/query`);
  url.search = new URLSearchParams({
    geometry: bbox.join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: '*',
    outSR: '4326',
    geometryPrecision: '7',
    resultRecordCount: String(MAX_POLIGONOS),
    f: 'geojson',
  }).toString();
  const data = await arcGisJson<{
    features?: Array<{ geometry?: Geometria | null; properties?: unknown }>;
    exceededTransferLimit?: boolean;
    properties?: { exceededTransferLimit?: boolean };
  }>(url);
  if (!Array.isArray(data?.features)) throw new Error(`IPT ${capa.nombre}: sin respuesta`);
  if (data.exceededTransferLimit || data.properties?.exceededTransferLimit) {
    throw new Error(`IPT ${capa.nombre}: demasiados polígonos para un predio`);
  }
  return data.features.flatMap((f) =>
    f.geometry ? [{ geometria: f.geometry, zona: canonicalIpt(capa, f.properties) }] : [],
  );
}

export async function poligonosIpt(geometry: Geometria): Promise<PoligonoIpt[]> {
  const bbox = rectangulo(geometry);
  const capas = IPT_AMBITOS.flatMap((a) => capasEn(bbox, a, ['zonificacion', 'riesgo', 'proteccion']));
  if (capas.length > MAX_CAPAS) throw new Error('IPT: el polígono cruza demasiados planes');
  return (await Promise.all(capas.map((c) => consultarCapa(c, bbox)))).flat();
}

/** Suma por zona las áreas de intersección (`m2[i]` corresponde a `poligonos[i]`). */
export function resumirZonas(poligonos: PoligonoIpt[], m2: Map<number, number>, totalM2: number): ZonificacionPredio {
  const porZona = new Map<string, { zona: IptPoligono; m2: number }>();
  poligonos.forEach(({ zona }, i) => {
    const area = m2.get(i) ?? 0;
    // Menos de 1 m² es el roce entre deslindes que no calzan, no una zona.
    if (area < 1) return;
    const key = [zona.ambito, zona.tipo, zona.instrumento, zona.zona, zona.nombre].join('|');
    const previo = porZona.get(key);
    if (previo) previo.m2 += area;
    else porZona.set(key, { zona, m2: area });
  });
  const zonas: ZonaPredio[] = [...porZona.values()]
    .sort((a, b) => b.m2 - a.m2)
    .map(({ zona, m2: area }) => ({
      ...zona,
      ha: area / 10_000,
      pct: totalM2 > 0 ? Math.min(100, (area / totalM2) * 100) : 0,
      lotes: zona.tipo === 'zonificacion' && zona.norma ? lotesTeoricos(area, zona.norma.sdpmM2) : null,
    }));
  return { zonas };
}
