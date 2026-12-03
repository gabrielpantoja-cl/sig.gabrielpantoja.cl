#!/usr/bin/env node
/**
 * Índice de las subcapas de Instrumentos de Planificación Territorial (IPT)
 * del MINVU. La zonificación NO se descarga: es una capa remota. El índice
 * solo dice qué servicio y subcapa pedir para cada rectángulo del mapa, sin
 * consultar las ~34 de servicios en cada vista.
 *
 * Uso:  npm run data:build:ipt          escribe src/lib/ipt-indice.json
 *       npm run data:check:ipt          compara con el índice vigente y sale
 *                                       con código 1 si el MINVU cambió algo
 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'ipt-indice.json');
const BASE = 'https://geoide.minvu.cl/server/rest/services';

/** PRC comunales; PRI/PRM/PREMVAL intercomunales. PRDU no zonifica suelo. */
function ambitoDe(servicio) {
  const nombre = servicio.split('/')[1];
  if (/^PRC_/.test(nombre)) return 'comunal';
  if (/^(PRI_|PRMS$|PRMC$|PREMVAL$)/.test(nombre)) return 'intercomunal';
  return null;
}

function tipoDe(nombre) {
  if (/riesgo|_AR$|restricci/i.test(nombre)) return 'riesgo';
  if (/protecc|resguardo/i.test(nombre)) return 'proteccion';
  if (/^l[ií]mite|_LU$/i.test(nombre)) return 'limite';
  return 'zonificacion';
}

async function getJson(url, intentos = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      return data;
    } catch (err) {
      if (i >= intentos) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

const round4 = (v, dir) => (dir < 0 ? Math.floor(v * 1e4) : Math.ceil(v * 1e4)) / 1e4;

async function construir() {
  const { services } = await getJson(`${BASE}/IPT?f=json`);
  const capas = [];
  const servicios = services
    .filter((s) => s.type === 'FeatureServer' && ambitoDe(s.name))
    .map((s) => s.name)
    .sort();

  for (const servicio of servicios) {
    const ruta = `${BASE}/${encodeURI(servicio)}/FeatureServer`;
    const { layers } = await getJson(`${ruta}/layers?f=json`);
    // Solo polígonos: las líneas y puntos no «contienen» un lugar.
    for (const layer of layers.filter((l) => l.geometryType === 'esriGeometryPolygon')) {
      const q = new URLSearchParams({ where: '1=1', returnExtentOnly: 'true', returnCountOnly: 'true', outSR: '4326', f: 'json' });
      const { extent, count } = await getJson(`${ruta}/${layer.id}/query?${q}`);
      if (!count || !extent || !Number.isFinite(extent.xmin)) continue;
      capas.push({
        servicio: servicio.split('/')[1],
        id: layer.id,
        nombre: layer.name.trim(),
        ambito: ambitoDe(servicio),
        tipo: tipoDe(layer.name.trim()),
        bbox: [round4(extent.xmin, -1), round4(extent.ymin, -1), round4(extent.xmax, 1), round4(extent.ymax, 1)],
        poligonos: count,
      });
    }
    process.stderr.write(`${servicio}: ${capas.length} capas acumuladas\n`);
  }
  capas.sort((a, b) => a.servicio.localeCompare(b.servicio) || a.id - b.id);
  return capas;
}

const capas = await construir();

if (process.argv.includes('--check')) {
  const previo = JSON.parse(await readFile(OUT, 'utf8')).capas;
  const clave = (c) => `${c.servicio}/${c.id} ${c.nombre}`;
  const firma = (c) => `${c.poligonos} ${c.bbox.join(',')}`;
  const antes = new Map(previo.map((c) => [clave(c), firma(c)]));
  const ahora = new Map(capas.map((c) => [clave(c), firma(c)]));
  const cambios = [
    ...[...ahora].filter(([k]) => !antes.has(k)).map(([k]) => `nueva: ${k}`),
    ...[...antes].filter(([k]) => !ahora.has(k)).map(([k]) => `eliminada: ${k}`),
    ...[...ahora].filter(([k, f]) => antes.has(k) && antes.get(k) !== f).map(([k, f]) => `cambió: ${k} (${antes.get(k)} → ${f})`),
  ];
  console.log(cambios.length ? cambios.join('\n') : 'Sin cambios en los IPT del MINVU.');
  process.exitCode = cambios.length ? 1 : 0;
} else {
  const lineas = capas.map((c) => `    ${JSON.stringify(c)}`).join(',\n');
  const hoy = new Date().toISOString().slice(0, 10);
  await writeFile(
    OUT,
    `{\n  "fuente": "MINVU · geoide.minvu.cl/server/rest/services/IPT",\n  "generado": "${hoy}",\n  "capas": [\n${lineas}\n  ]\n}\n`,
  );
  console.log(`${capas.length} capas → ${OUT}`);
}
