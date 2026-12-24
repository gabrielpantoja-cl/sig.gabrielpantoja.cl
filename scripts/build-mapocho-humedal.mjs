#!/usr/bin/env node
/**
 * ETL reproducible — «Mapocho, de la nieve al valle», capítulo del humedal: el
 * corredor verde del río, kilómetro a kilómetro y mes a mes.
 *
 * Mide qué parte de una franja de 150 m a cada lado del cauce tiene vegetación
 * activa (NDVI > 0,4) en la fecha más despejada de cada mes, con Sentinel-2 L2A
 * a 20 m. «Verde» es cualquier vegetación: ribera, parque, cultivo o maleza.
 *
 * El eje es el del Banco Nacional de Aguas (DGA) llevado al centro del trazado
 * que propusieron los municipios (dic-2022, 732 ha), que calza con la imagen.
 * Ese trazado solo sirve de guía: el humedal declarado (R.E. 9.638/2025) mide
 * 647 ha y su cartografía oficial no se puede descargar al 2026-12-24.
 *
 * Uso:  npm run data:build:mapocho-humedal [-- --redibujar]
 * Antes: `npm run data:build:red-drenaje` (deja la red original en caché).
 */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import sharp from 'sharp';
import { lonLatToUtm, utmToLonLat } from '../src/lib/coordenadas.ts';
import { agruparPasadas, curvaColor, unirFranjas } from './mapocho-escenas.mjs';
import {
  NDVI_VERDE,
  anillosKml,
  centrarEje,
  ejeMasCorto,
  fechaPorMes,
  kmPorPixel,
  puntosCada,
  suavizar,
  verdePorKm,
} from './mapocho-humedal.mjs';
import { buscarEscenas, enParalelo, leerVentana, reintentar } from './sentinel2.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'scripts', '.cache', 'mapocho-humedal');
const OUT = join(ROOT, 'public', 'data');
const TRAZADO_URL = 'https://biodiversidadrm.mma.gob.cl/wp-content/uploads/2023/11/Rio-Mapocho-13.kmz_.zip';
const ANIO = 2026;
/** El río cruza dos cuadrículas; una pasada trae las dos el mismo día. */
const CUADRICULAS = ['19HCD', '19HCC'];
const BANDAS = ['scl', 'red', 'green', 'blue', 'nir'];
const RECUADRO = [325000, 6282600, 370600, 6308200];
/** Primer y último vértice de la R.E. 9.638: aguas arriba y límite poniente. */
const DESDE = [369976, 6306380];
const HASTA = [325610, 6283135];
const RADIO_M = 150;
const PIXEL_M = 20;
/** Bajo este % de la franja visto, la fecha no representa al mes. */
const VISTO_MINIMO = 80;
/** Bajo este % visto, el kilómetro queda sin dato en ese mes. */
const VISTO_MINIMO_KM = 60;
const TESELA_PX = 512;
const PIXEL_VIDEO_M = 10;
/** Media vista del video, en metros: qué teselas se necesitan junto al río. */
const VISTA = [4400, 2500];
const REDIBUJAR = process.argv.includes('--redibujar');

const log = (...a) => console.log('[mapocho-humedal]', ...a);
const aUtm = ([lon, lat]) => lonLatToUtm(lon, lat, 19);
const existe = (f) => access(f).then(() => true, () => false);

async function leerTrazado() {
  const archivo = join(CACHE, 'trazado.zip');
  if (!(await existe(archivo))) {
    const datos = await reintentar(async () => {
      const res = await fetch(TRAZADO_URL, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`Trazado: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    });
    await writeFile(archivo, datos);
  }
  const zip = unzipSync(await readFile(archivo));
  const kmz = Object.entries(zip).find(([n]) => n.endsWith('.kmz') && !n.startsWith('__MACOSX'));
  const kml = Object.entries(unzipSync(kmz[1])).find(([n]) => n.endsWith('.kml'));
  return anillosKml(strFromU8(kml[1])).map((r) => r.map(aUtm));
}

async function leerEje() {
  const red = JSON.parse(await readFile(join(ROOT, 'scripts', '.cache', 'red-drenaje', 'red-drenaje-raw.geojson'), 'utf8'));
  const lineas = red.features
    .filter((f) => f.properties.NOMBRE === 'Rio Mapocho')
    .flatMap(({ geometry: g }) => (g.type === 'LineString' ? [g.coordinates] : g.coordinates))
    .map((l) => l.map(aUtm));
  const dga = puntosCada(ejeMasCorto(lineas, DESDE, HASTA), 20);
  return puntosCada(suavizar(centrarEje(dga, await leerTrazado()), 4), 20);
}

function dentro([x, y], anillo) {
  let si = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si;
  }
  return si;
}

/** Comunas a cada lado del cauce en cada kilómetro (el río suele ser el límite). */
async function comunasPorKm(puntos, total) {
  const geo = JSON.parse(await readFile(join(OUT, 'limites-comunales.geojson'), 'utf8'));
  const comunas = geo.features.map((f) => ({
    nombre: f.properties.comuna ?? f.properties.COMUNA ?? f.properties.nombre,
    poligonos: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates,
  }));
  const comunaEn = (p) => {
    const ll = utmToLonLat(p[0], p[1], 19);
    return comunas.find((c) => c.poligonos.some((pol) => dentro(ll, pol[0]) && !pol.slice(1).some((h) => dentro(ll, h))))?.nombre;
  };
  return Array.from({ length: total }, (_, k) => {
    const votos = new Map();
    for (let m = k * 50; m < (k + 1) * 50; m += 5) {
      const a = puntos[m].p;
      const b = puntos[Math.min(puntos.length - 1, m + 5)].p;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      for (const lado of [-RADIO_M, RADIO_M]) {
        const c = comunaEn([a[0] - ((b[1] - a[1]) / l) * lado, a[1] + ((b[0] - a[0]) / l) * lado]);
        if (c) votos.set(c, (votos.get(c) ?? 0) + 1);
      }
    }
    return [...votos].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  });
}

const banda = async (escenas, nombre, pixel) =>
  unirFranjas(await Promise.all(escenas.map((e) => leerVentana(e.assets[nombre], RECUADRO, pixel))));

/** Lee con caché en disco: la segunda corrida solo baja lo nuevo. */
async function conCache(nombre, fn) {
  const archivo = join(CACHE, nombre);
  try {
    return JSON.parse(await readFile(archivo, 'utf8'));
  } catch {
    const valor = await fn();
    await writeFile(archivo, JSON.stringify(valor));
    return valor;
  }
}

/** Imagen a 10 m en teselas, solo las que se ven al seguir el río. */
async function dibujarTeselas(fecha, escenas, puntos) {
  const [oeste, sur, este, norte] = RECUADRO;
  const w = (este - oeste) / PIXEL_VIDEO_M;
  const h = (norte - sur) / PIXEL_VIDEO_M;
  const lado = TESELA_PX * PIXEL_VIDEO_M;
  const teselas = [];
  for (let f = 0; f * TESELA_PX < h; f++) {
    for (let c = 0; c * TESELA_PX < w; c++) {
      const x0 = oeste + c * lado;
      const y1 = norte - f * lado;
      const cerca = puntos.some(({ p }) =>
        p[0] > x0 - VISTA[0] && p[0] < x0 + lado + VISTA[0] && p[1] < y1 + VISTA[1] && p[1] > y1 - lado - VISTA[1]);
      if (cerca) teselas.push([c, f]);
    }
  }
  const carpeta = join(OUT, 'mapocho', 'rio');
  await mkdir(carpeta, { recursive: true });
  const ruta = ([c, f]) => join(carpeta, `${c}-${f}.webp`);
  const hechas = (await Promise.all(teselas.map((t) => existe(ruta(t))))).every(Boolean);
  if (!hechas || REDIBUJAR) {
    log(`dibujando ${teselas.length} teselas del ${fecha}`);
    const bandas = await Promise.all(['red', 'green', 'blue'].map((b) => banda(escenas, b, PIXEL_VIDEO_M)));
    const rgb = Buffer.alloc(w * h * 3);
    // El valle no tiene nieve que cuidar: la misma curva, 1,5 veces más clara.
    bandas.forEach((datos, c) => {
      for (let i = 0; i < datos.length; i++) rgb[i * 3 + c] = Math.min(255, curvaColor(datos[i]) * 1.5);
    });
    await enParalelo(teselas, 4, ([c, f]) => {
      const left = c * TESELA_PX;
      const top = f * TESELA_PX;
      return sharp(rgb, { raw: { width: w, height: h, channels: 3 } })
        .extract({ left, top, width: Math.min(TESELA_PX, w - left), height: Math.min(TESELA_PX, h - top) })
        .webp({ quality: 62, effort: 6 })
        .toFile(ruta([c, f]));
    });
  }
  return teselas;
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  const hoy = new Date().toISOString().slice(0, 10);
  const puntos = await leerEje();
  const total = Math.floor(puntos[puntos.length - 1].m / 1000);
  const km = kmPorPixel(puntos, RECUADRO, PIXEL_M, RADIO_M);
  const franja = km.reduce((n, k) => n + (k >= 0 && k < total ? 1 : 0), 0);
  log(`eje: ${total} km, franja de ${Math.round((franja * PIXEL_M ** 2) / 1e4)} ha`);

  const pasadas = (
    await Promise.all(CUADRICULAS.map((c) => buscarEscenas(c, `${ANIO}-01-01`, `${ANIO}-12-31`, BANDAS)))
  ).flatMap(agruparPasadas);
  const porFecha = Map.groupBy(pasadas, (p) => p.fecha);
  let fallidas = 0;
  const vistas = await enParalelo([...porFecha.keys()].sort(), 10, async (fecha) => {
    const escenas = porFecha.get(fecha).flatMap((p) => p.escenas);
    try {
      const { visto } = await conCache(`${escenas.map((e) => e.id).join('+')}.json`, async () => {
        const uno = new Uint16Array(km.length).fill(1);
        const tramos = verdePorKm(km, total, await banda(escenas, 'scl', PIXEL_M), uno, uno);
        return { visto: Math.round(tramos.reduce((s, t) => s + t.visto, 0) / total) };
      });
      return { fecha, visto, escenas };
    } catch (e) {
      fallidas++;
      log(`ilegible ${fecha}: ${e.message}`);
      return null;
    }
  });
  if (fallidas > 3) throw new Error(`${fallidas} fechas ilegibles; no se escribe la serie`);
  const elegidas = fechaPorMes(vistas.filter(Boolean), VISTO_MINIMO);
  log(`fechas: ${elegidas.map((f) => `${f.fecha} (${f.visto} %)`).join(', ')}`);

  const meses = await enParalelo(elegidas, 4, async ({ fecha, escenas }) => {
    const tramos = await conCache(`verde-${fecha}-${escenas.map((e) => e.id).join('+')}.json`, async () => {
      const [scl, red, nir] = await Promise.all(['scl', 'red', 'nir'].map((b) => banda(escenas, b, PIXEL_M)));
      return verdePorKm(km, total, scl, red, nir);
    });
    return {
      fecha,
      verde: tramos.map((t) => (t.visto >= VISTO_MINIMO_KM ? t.verde : null)),
      escenas: escenas.map((e) => e.id),
    };
  });

  const ultima = elegidas[elegidas.length - 1];
  const teselas = await dibujarTeselas(ultima.fecha, ultima.escenas, puntos);
  // Miniatura del marcador y vista del popup en «Paisajes en el tiempo»: un
  // tramo con el río urbano a la vista (columna 2, fila 1 de la misma escena).
  const teselaVista = join(OUT, 'mapocho', 'rio', '2-1.webp');
  await sharp(teselaVista)
    .resize(88, 88, { fit: 'cover' })
    .webp({ quality: 78 })
    .toFile(join(OUT, 'mapocho', 'humedal-miniatura.webp'));
  await sharp(teselaVista)
    .extract({ left: 0, top: 40, width: 512, height: 288 })
    .webp({ quality: 72 })
    .toFile(join(OUT, 'mapocho', 'humedal-vista.webp'));
  await writeFile(
    join(OUT, 'mapocho-humedal.json'),
    `${JSON.stringify({
      comunas: await comunasPorKm(puntos, total),
      meses,
      video: { fecha: ultima.fecha, recuadro: RECUADRO, pixel: PIXEL_VIDEO_M, tesela: TESELA_PX, teselas },
      radio: RADIO_M,
      eje: puntos.filter((_, i) => i % 5 === 0).map(({ p }) => p.map(Math.round)),
    })}\n`,
  );
  await writeFile(
    join(OUT, 'mapocho-humedal.meta.json'),
    `${JSON.stringify(
      {
        source: 'Copernicus Sentinel-2 L2A (Element 84 Earth Search / AWS Open Data)',
        source_url: 'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a',
        license: 'Contiene datos Copernicus Sentinel modificados, de uso libre con atribución',
        eje: 'DGA, Banco Nacional de Aguas (CC-BY 4.0), centrado en el trazado propuesto por los municipios (dic-2022)',
        trazado_url: TRAZADO_URL,
        humedal: 'Res. Ex. 9.638 del 31-12-2025, Ministerio del Medio Ambiente: 647,01 ha en 13 comunas',
        downloaded_at: hoy,
        feature_count: total,
        crs: 'EPSG:32719',
        recuadro_utm: RECUADRO,
        pixel_m: PIXEL_M,
        radio_m: RADIO_M,
        fechas_ilegibles: fallidas,
        processing:
          `Por kilómetro del eje: % de los píxeles vistos a ≤ ${RADIO_M} m con NDVI > ${NDVI_VERDE}. ` +
          `Una fecha por mes: la más despejada (≥ ${VISTO_MINIMO} % de la franja). Vistos: SCL distinto de 0, 1, 3, 8, 9 y 10.`,
        note:
          'Vegetación activa de cualquier tipo (ribera, parque, cultivo o maleza). No es el límite legal del ' +
          'humedal ni mide su salud, especies nativas o calidad del agua.',
      },
      null,
      2,
    )}\n`,
  );
  log(`listo: ${total} km × ${meses.length} meses, ${teselas.length} teselas`);
}

main().catch((err) => {
  console.error('[mapocho-humedal] ERROR:', err.message);
  process.exit(1);
});
