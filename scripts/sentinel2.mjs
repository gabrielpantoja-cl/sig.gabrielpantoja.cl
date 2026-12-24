/**
 * Lectura de Sentinel-2 L2A para los ETL de «Mapocho, de la nieve al valle»:
 * catálogo STAC de Element 84 y ventanas de los COG públicos, sin clave.
 */
import { fromUrl } from 'geotiff';

const STAC = 'https://earth-search.aws.element84.com/v1/search';

export async function enParalelo(lista, n, fn) {
  const salida = new Array(lista.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < lista.length) {
        const k = i++;
        salida[k] = await fn(lista[k]);
      }
    }),
  );
  return salida;
}

export async function reintentar(fn, veces = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= veces) throw e;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

/** Escenas de una cuadrícula MGRS entre dos fechas, con el enlace de cada banda. */
export async function buscarEscenas(cuadricula, desde, hasta, bandas) {
  const base = {
    collections: ['sentinel-2-l2a'],
    query: { 'grid:code': { eq: `MGRS-${cuadricula}` } },
    datetime: `${desde}T00:00:00Z/${hasta}T23:59:59Z`,
    limit: 100,
    fields: {
      include: ['id', 'properties.datetime', 'properties.s2:processing_baseline',
        ...bandas.map((b) => `assets.${b}.href`)],
      exclude: ['geometry', 'links'],
    },
  };
  const items = [];
  let body = base;
  for (;;) {
    const json = await reintentar(async () => {
      const res = await fetch(STAC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) throw new Error(`STAC respondió ${res.status}`);
      return res.json();
    });
    items.push(...json.features);
    const next = json.links?.find((l) => l.rel === 'next');
    if (!next?.body) break;
    body = { ...base, ...next.body };
  }
  return items.map((f) => ({
    id: f.id,
    fecha: f.properties.datetime.slice(0, 10),
    version: f.properties['s2:processing_baseline'],
    assets: Object.fromEntries(Object.entries(f.assets).map(([k, v]) => [k, v.href])),
  }));
}

/**
 * Ventana [oeste, sur, este, norte] (m UTM) en el nivel de `pixel` metros de la
 * pirámide del COG. Fuera de la imagen devuelve 0, que es «sin dato».
 */
export async function leerVentana(href, [oeste, sur, este, norte], pixel) {
  return reintentar(async () => {
    const tiff = await fromUrl(href, { blockSize: 1 << 16 }, AbortSignal.timeout(60_000));
    const base = await tiff.getImage(0);
    const [x0, y0] = base.getOrigin();
    const lado = Math.abs(base.getResolution()[0]) * base.getWidth();
    for (let k = 0; k < (await tiff.getImageCount()); k++) {
      const img = await tiff.getImage(k);
      if (Math.round(lado / img.getWidth() / 10) * 10 !== pixel) continue;
      const c0 = Math.round((oeste - x0) / pixel);
      const r0 = Math.round((y0 - norte) / pixel);
      const window = [c0, r0, c0 + (este - oeste) / pixel, r0 + (norte - sur) / pixel];
      return (await img.readRasters({ window, fillValue: 0 }))[0];
    }
    throw new Error(`Sin nivel de ${pixel} m: ${href}`);
  });
}
