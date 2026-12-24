#!/usr/bin/env node
/**
 * ETL reproducible — Piloto «Mapocho, de la nieve al valle», capítulo 1: nieve.
 *
 * Serie de superficie nevada de la cuenca alta (Yerba Loca y Los Bronces) desde
 * Sentinel-2 L2A (COG públicos de Element 84 / AWS, sin clave). Lee cada pasada
 * a 80 m dentro de un recuadro fijo y mide la nieve de dos formas: el índice
 * NDSI y la clase 11 de SCL. La cifra a publicar es NDSI: contrastadas con el
 * color real (2026-12-24), SCL marca roca como nieve en primavera (hasta +25
 * puntos) y pierde la nieve en sombra en invierno (hasta -25). SCL queda en la
 * serie solo como control. Mide SUPERFICIE cubierta, no agua acumulada.
 *
 * Uso:  npm run data:build:mapocho [-- --redibujar]
 *
 * Las lecturas quedan en scripts/.cache/mapocho/ por id de escena: la segunda
 * corrida solo descarga pasadas nuevas y da las mismas cifras. Los cuadros del
 * video que ya existen no se rehacen, salvo con `--redibujar`.
 */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromUrl } from 'geotiff';
import sharp from 'sharp';
import {
  NDSI_UMBRAL,
  NIR_MINIMO,
  agruparPasadas,
  curvaColor,
  fechaPorAnio,
  fechasDelAnio,
  medirNdsi,
  medirScl,
  unirFranjas,
} from './mapocho-escenas.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'scripts', '.cache', 'mapocho');
const OUT = join(ROOT, 'public', 'data');
const STAC = 'https://earth-search.aws.element84.com/v1/search';

const TRAMO = {
  id: 'cuenca-alta',
  nombre: 'Cuenca alta: Yerba Loca y Los Bronces',
  cuadricula: '19HCD',
  /** UTM 19S (m), alineado a 80 m. Equivale a -70,33/-33,28 a -70,17/-33,10. */
  recuadro: [376000, 6316960, 390960, 6336960],
};
const DESDE = 2019;
/** Bajo este % de recuadro visto, la fecha no entra en la serie. */
const VALIDO_MINIMO = 80;
const PIXEL_M = 80;
const PARALELO = 32;
/** Cuadros del comparador: la misma época de cada año, a 20 m. */
const DIA_CUADRO = '11-28';
const PIXEL_CUADRO_M = 20;
const ANIO_VIDEO = 2026;
const REDIBUJAR = process.argv.includes('--redibujar');

const log = (...a) => console.log('[mapocho]', ...a);

async function enParalelo(lista, n, fn) {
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

async function reintentar(fn, veces = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= veces) throw e;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function buscar(desde, hasta) {
  const base = {
    collections: ['sentinel-2-l2a'],
    query: { 'grid:code': { eq: `MGRS-${TRAMO.cuadricula}` } },
    datetime: `${desde}T00:00:00Z/${hasta}T23:59:59Z`,
    limit: 100,
    fields: {
      include: ['id', 'properties.datetime', 'properties.s2:processing_baseline',
        'assets.scl.href', 'assets.green.href', 'assets.nir.href', 'assets.swir16.href'],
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
    if (!next?.body) return items;
    body = { ...base, ...next.body };
  }
}

/** Recuadro del tramo en el nivel de `pixel` metros de la pirámide del COG. */
async function leer(href, pixel = PIXEL_M) {
  return reintentar(async () => {
    const tiff = await fromUrl(href, { blockSize: 1 << 16 }, AbortSignal.timeout(45_000));
    const base = await tiff.getImage(0);
    const [x0, y0] = base.getOrigin();
    const lado = Math.abs(base.getResolution()[0]) * base.getWidth();
    for (let k = 0; k < (await tiff.getImageCount()); k++) {
      const img = await tiff.getImage(k);
      if (Math.round(lado / img.getWidth() / 10) * 10 !== pixel) continue;
      const [oeste, sur, este, norte] = TRAMO.recuadro;
      const c0 = Math.round((oeste - x0) / pixel);
      const r0 = Math.round((y0 - norte) / pixel);
      const window = [c0, r0, c0 + (este - oeste) / pixel, r0 + (norte - sur) / pixel];
      return (await img.readRasters({ window }))[0];
    }
    throw new Error(`Sin nivel de ${pixel} m: ${href}`);
  });
}

const banda = async (pasada, nombre, pixel) =>
  unirFranjas(await Promise.all(pasada.escenas.map((e) => leer(e.assets[nombre], pixel))));

async function medir(pasada) {
  const archivo = join(CACHE, `${pasada.escenas.map((e) => e.id).join('+')}.json`);
  try {
    return JSON.parse(await readFile(archivo, 'utf8'));
  } catch {
    // aún no leída
  }
  const scl = await banda(pasada, 'scl');
  const m = medirScl(scl);
  let nieveNdsi = null;
  if (m.valido >= VALIDO_MINIMO) {
    const [green, nir, swir] = await Promise.all(['green', 'nir', 'swir16'].map((b) => banda(pasada, b)));
    nieveNdsi = medirNdsi(scl, green, nir, swir);
  }
  const punto = {
    fecha: pasada.fecha,
    nieveNdsi,
    nieveScl: m.nieveScl,
    valido: m.valido,
    satelite: pasada.satelite,
    version: pasada.version,
    escenas: pasada.escenas.map((e) => e.id),
  };
  await writeFile(archivo, JSON.stringify(punto));
  return punto;
}

/** Color real del recuadro (norte arriba, UTM 19S) en WebP. */
async function dibujar(pasada, archivo, quality) {
  const [oeste, sur, este, norte] = TRAMO.recuadro;
  const width = (este - oeste) / PIXEL_CUADRO_M;
  const height = (norte - sur) / PIXEL_CUADRO_M;
  const destino = join(OUT, archivo);
  const existe = await access(destino).then(() => true, () => false);
  if (existe && !REDIBUJAR) return { archivo, width, height };
  const bandas = await Promise.all(['red', 'green', 'blue'].map((b) => banda(pasada, b, PIXEL_CUADRO_M)));
  const rgb = Buffer.alloc(width * height * 3);
  bandas.forEach((datos, c) => {
    for (let i = 0; i < datos.length; i++) rgb[i * 3 + c] = curvaColor(datos[i]);
  });
  await sharp(rgb, { raw: { width, height, channels: 3 } }).webp({ quality, effort: 6 }).toFile(destino);
  return { archivo, width, height };
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir(join(OUT, 'mapocho', String(ANIO_VIDEO)), { recursive: true });
  const hoy = new Date().toISOString().slice(0, 10);
  const semestres = [];
  for (let a = DESDE; a <= Number(hoy.slice(0, 4)); a++) {
    semestres.push([`${a}-01-01`, `${a}-06-30`], [`${a}-07-01`, `${a}-12-31`]);
  }
  const items = (await enParalelo(semestres, 6, ([d, h]) => buscar(d, h))).flat();
  const pasadas = agruparPasadas(
    items.map((f) => ({
      id: f.id,
      fecha: f.properties.datetime.slice(0, 10),
      version: f.properties['s2:processing_baseline'],
      assets: Object.fromEntries(Object.entries(f.assets).map(([k, v]) => [k, v.href])),
    })),
  );
  log(`${items.length} escenas, ${pasadas.length} pasadas`);

  let fallidas = 0;
  const puntos = await enParalelo(pasadas, PARALELO, (p) =>
    medir(p).catch((e) => {
      fallidas++;
      log(`ilegible ${p.escenas[0].id}: ${e.message}`);
      return null;
    }),
  );
  if (fallidas > pasadas.length * 0.02) throw new Error(`${fallidas} pasadas ilegibles; no se escribe la serie`);
  const serie = puntos.filter((p) => p && p.valido >= VALIDO_MINIMO);

  const porEscena = new Map(pasadas.map((p) => [p.escenas[0].id, p]));
  const cuadro = async (punto, archivo, quality) => ({
    fecha: punto.fecha,
    nieveNdsi: punto.nieveNdsi,
    ...(await dibujar(porEscena.get(punto.escenas[0]), archivo, quality)),
  });
  const cuadros = await enParalelo(fechaPorAnio(serie, DIA_CUADRO), 8, (p) =>
    cuadro(p, `mapocho/nieve-${p.fecha.slice(0, 4)}.webp`, 78));
  const video = await enParalelo(fechasDelAnio(serie, ANIO_VIDEO), 8, (p) =>
    cuadro(p, `mapocho/${ANIO_VIDEO}/${p.fecha}.webp`, 58));
  log(`${video.length} cuadros del video de ${ANIO_VIDEO}`);
  // Marcador de la capa «Paisajes en el tiempo»: 2× los 44 px del ícono.
  await sharp(join(OUT, cuadros[cuadros.length - 1].archivo)).resize(88, 88).webp({ quality: 78 })
    .toFile(join(OUT, 'mapocho', 'miniatura.webp'));
  // Miniatura de la capa en el catálogo: un cuadro con nieve y suelo a la vista.
  await sharp(join(OUT, cuadros.find((c) => c.fecha.startsWith('2024')).archivo)).resize(112, 80)
    .webp({ quality: 82 }).toFile(join(OUT, '..', 'layer-thumbs', 'paisajes.webp'));
  log(`${cuadros.length} cuadros: ${cuadros.map((c) => c.fecha).join(', ')}`);

  await writeFile(
    join(OUT, 'mapocho-nieve.json'),
    `${JSON.stringify({ tramo: TRAMO.id, nombre: TRAMO.nombre, cuadros, video, serie }, null, 1)}\n`,
  );
  await writeFile(
    join(OUT, 'mapocho-nieve.meta.json'),
    `${JSON.stringify(
      {
        source: 'Copernicus Sentinel-2 L2A (Element 84 Earth Search / AWS Open Data)',
        source_url: 'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a',
        license: 'Contiene datos Copernicus Sentinel modificados, de uso libre con atribución',
        downloaded_at: hoy,
        feature_count: serie.length,
        crs: 'EPSG:32719',
        recuadro_utm: TRAMO.recuadro,
        pixel_m: PIXEL_M,
        valido_minimo_pct: VALIDO_MINIMO,
        pasadas_revisadas: pasadas.length,
        pasadas_ilegibles: fallidas,
        processing:
          `nieveNdsi: % de píxeles vistos con (green - swir16) / (green + swir16) > ${NDSI_UMBRAL} y nir > ${NIR_MINIMO}; ` +
          'nieveScl: % de píxeles vistos con SCL = 11. Vistos: SCL distinto de 0, 1, 3, 8, 9 y 10. ' +
          `Cuadros: fecha más cercana al ${DIA_CUADRO} con ≥ 90 % visto, a ${PIXEL_CUADRO_M} m, red/green/blue con una sola curva (DN/12000)^0,5. Video: todas las fechas de ${ANIO_VIDEO} con ≥ 90 % visto.`,
        note:
          'Superficie cubierta de nieve o hielo, no profundidad ni agua acumulada. Usar nieveNdsi; ' +
          'nieveScl es solo control (sobrestima en primavera y omite nieve en sombra en invierno).',
      },
      null,
      2,
    )}\n`,
  );
  log(`listo: ${serie.length} fechas con ≥ ${VALIDO_MINIMO} % visto`);
}

main().catch((err) => {
  console.error('[mapocho] ERROR:', err.message);
  process.exit(1);
});
