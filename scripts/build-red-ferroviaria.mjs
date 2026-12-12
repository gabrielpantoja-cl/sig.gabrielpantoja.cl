#!/usr/bin/env node
/**
 * ETL reproducible — Red ferroviaria de Chile (Biblioteca del Congreso
 * Nacional, SIIT · Mapas vectoriales).
 *
 * Ni el MTT ni EFE publican una cobertura vectorial abierta de la red. La BCN
 * la publica como «polilíneas de la red ferroviaria de Chile», síntesis de
 * fuentes oficiales (edición 2019 según el metadato del shapefile), con un
 * único atributo temático: si el tramo estaba activo en 2016 (Activ_2016 =
 * SI | NO | vacío). Cubre de Arica a Chiloé.
 *
 * Se descarga el zip ORIGINAL de la BCN y no el espejo de geoportal.cl: el
 * espejo trae las mismas coordenadas UTM 19S pero con un .prj que declara
 * WGS84 (EPSG:4326), así que reproyectarlo según su .prj daría basura.
 *
 * IMPORTANTE: ejes referenciales («no apto para trabajos que exijan precisión
 * geodésica», BCN). No representan la faja vía, el dominio de EFE ni
 * servidumbres; nunca derivarlos con buffers.
 *
 * Uso: npm run data:build:red-ferroviaria
 */

import { execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CACHE = join(__dirname, '.cache', 'red-ferroviaria');
const EXTRACT_DIR = join(CACHE, 'shp');
const OUT_DIR = join(ROOT, 'public', 'data');

const SOURCE = {
  name: 'Biblioteca del Congreso Nacional de Chile — SIIT · Mapas vectoriales — Red ferroviaria',
  // www.bcn.cl/obtienearchivo responde 302 a este host; se usa el destino.
  url: 'https://obtienearchivo.bcn.cl/obtienearchivo?id=repositorio/10221/10401/2/Red_Ferroviaria.zip',
  catalog: 'https://www.bcn.cl/siit/mapas_vectoriales/index_html',
  mirror: 'https://www.geoportal.cl/geoportal/catalog/download/a29f7a5d-95f9-38ff-83f3-bebc40ddadc7',
  terms:
    'Publicada por la BCN bajo el principio de transparencia de la función pública: se puede «usar libremente esta información» citando a la Biblioteca del Congreso Nacional de Chile (datos.gob.cl la lista como CC BY). Material referencial, no apto para trabajos que exijan precisión geodésica.',
};

// Obejto (sic) solo repite «LINEA FERREA» o viene vacío, y st_length_ duplica
// Largo_Km en metros: se descartan.
const FINAL_FIELDS = ['Activ_2016', 'Largo_Km'];
const PRECISION = 0.00001;
const ZIP_PATH = join(CACHE, 'Red_Ferroviaria.zip');
const OUT_GEOJSON = join(OUT_DIR, 'red-ferroviaria.geojson');
const OUT_META = join(OUT_DIR, 'red-ferroviaria.meta.json');

const log = (...args) => console.log('[red-ferroviaria]', ...args);

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function download() {
  if (await exists(ZIP_PATH)) {
    log('zip ya en caché, omitiendo descarga');
    return;
  }
  log('descargando Red ferroviaria desde la BCN (~1,5 MB)…');
  const res = await fetch(SOURCE.url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Descarga falló: HTTP ${res.status}`);
  if (!(res.headers.get('content-type') ?? '').includes('zip')) {
    throw new Error(`La BCN no devolvió un zip (${res.headers.get('content-type')})`);
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(ZIP_PATH));
}

async function unzip() {
  if (await exists(EXTRACT_DIR)) {
    log('zip ya extraído, omitiendo unzip');
    return;
  }
  execFileSync('unzip', ['-o', '-q', ZIP_PATH, '-d', EXTRACT_DIR], { stdio: 'inherit' });
}

async function findFile(dir, pattern) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = await findFile(path, pattern);
      if (found) return found;
    } else if (pattern.test(entry.name)) {
      return path;
    }
  }
  return null;
}

function mapshaperBin() {
  const require = createRequire(import.meta.url);
  return require.resolve('mapshaper/bin/mapshaper');
}

function mapshaperVersion() {
  try {
    const require = createRequire(import.meta.url);
    return require('mapshaper/package.json').version;
  } catch {
    return 'desconocida';
  }
}

function convert(shpPath) {
  log(`reproyectando a WGS84 (precision=${PRECISION}, sin simplificar)…`);
  execFileSync(
    'node',
    [
      mapshaperBin(),
      shpPath,
      '-proj',
      'wgs84',
      '-filter-fields',
      FINAL_FIELDS.join(','),
      '-o',
      'force',
      `precision=${PRECISION}`,
      'format=geojson',
      OUT_GEOJSON,
    ],
    { stdio: 'inherit' },
  );
}

function bounds(geojson) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const feature of geojson.features) {
    const lines =
      feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const line of lines) {
      for (const [x, y] of line) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  return [minX, minY, maxX, maxY].map((value) => Number(value.toFixed(4)));
}

async function writeMeta(geojson, prj) {
  const activity = {};
  for (const feature of geojson.features) {
    const key = feature.properties?.Activ_2016 || 'sin dato';
    activity[key] = (activity[key] ?? 0) + 1;
  }
  const meta = {
    source: SOURCE.name,
    source_url: SOURCE.url,
    catalog_url: SOURCE.catalog,
    mirror_url: SOURCE.mirror,
    terms: SOURCE.terms,
    downloaded_at: new Date().toISOString().slice(0, 10),
    vintage:
      'Sin fecha de corte declarada. Edición del shapefile: 2019 (metadato CreaDate 2019-10-16); el estado de actividad corresponde a 2016.',
    feature_count: geojson.features.length,
    activ_2016_counts: activity,
    bbox: bounds(geojson),
    coverage: 'Arica a Chiloé (extensión de la fuente)',
    source_crs: prj,
    crs: 'EPSG:4326 (reproyectado desde UTM 19S con mapshaper)',
    fields: FINAL_FIELDS,
    processing:
      `zip original de la BCN → mapshaper -proj wgs84 -filter-fields ${FINAL_FIELDS.join(',')} ` +
      `precision=${PRECISION}. Sin simplificación geométrica. Se descartan Obejto (solo «LINEA FERREA» o vacío) y st_length_ (Largo_Km en metros). ` +
      'No se usa el espejo de geoportal.cl: su .prj declara WGS84 sobre coordenadas UTM 19S.',
    mapshaper_version: mapshaperVersion(),
    note:
      'Ejes ferroviarios referenciales de la BCN. NO representan la faja vía, el dominio de EFE, servidumbres ni zonas de restricción; no permiten determinar anchos ni afectaciones. Activ_2016 indica si el tramo estaba activo en 2016, no su estado actual. Para uso normativo, consultar a EFE y los títulos e inscripciones correspondientes.',
  };
  await writeFile(OUT_META, `${JSON.stringify(meta, null, 2)}\n`);
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir(OUT_DIR, { recursive: true });
  await download();
  await unzip();

  const shp = await findFile(EXTRACT_DIR, /red_ferroviaria\.shp$/i);
  const prjPath = await findFile(EXTRACT_DIR, /red_ferroviaria\.prj$/i);
  if (!shp || !prjPath) throw new Error(`No se encontró el shapefile (.shp + .prj) en ${EXTRACT_DIR}`);
  const prj = (await readFile(prjPath, 'utf8')).trim();
  if (!/UTM_Zone_19S/i.test(prj)) {
    throw new Error(`CRS inesperado en la fuente (se esperaba UTM 19S): ${prj.slice(0, 80)}`);
  }
  convert(shp);

  const geojson = JSON.parse(await readFile(OUT_GEOJSON, 'utf8'));
  if (!Array.isArray(geojson.features) || geojson.features.length === 0) {
    throw new Error('La salida no contiene features');
  }
  const invalid = geojson.features.find(
    (feature) => !['LineString', 'MultiLineString'].includes(feature.geometry?.type),
  );
  if (invalid) throw new Error(`Geometría inesperada: ${invalid.geometry?.type ?? 'null'}`);
  const [minX, minY, maxX, maxY] = bounds(geojson);
  if (minX < -76 || maxX > -66 || minY < -56 || maxY > -17) {
    throw new Error(`La salida cae fuera de Chile (bbox ${[minX, minY, maxX, maxY]}): revisar la proyección`);
  }

  await writeMeta(geojson, prj);
  const { size } = await stat(OUT_GEOJSON);
  log(`listo: ${geojson.features.length} tramos · ${(size / 1024 / 1024).toFixed(1)} MB`);
  log(`salida: ${OUT_GEOJSON}`);
  log(`manifiesto: ${OUT_META}`);
}

main().catch((error) => {
  console.error('[red-ferroviaria] ERROR:', error.message);
  process.exit(1);
});
