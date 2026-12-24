/**
 * Lógica pura del piloto Mapocho: agrupar escenas en pasadas y medir nieve.
 * Sin red ni archivos, para poder probarla (`mapocho-escenas.test.mjs`).
 */

/** Clases SCL sin observación útil del suelo: sin dato, saturado, sombra de
 *  nube, nube media y alta, cirro. */
const SCL_SIN_VISTA = new Set([0, 1, 3, 8, 9, 10]);
const SCL_NIEVE = 11;

/** NDSI > 0,4 es el umbral clásico de nieve (Dozier 1989; Hall et al. 1995). El
 *  piso de infrarrojo cercano descarta agua, que también da NDSI alto. */
export const NDSI_UMBRAL = 0.4;
export const NIR_MINIMO = 0.11;

/**
 * Una pasada por satélite y día. `_0`/`_1` pueden ser la misma imagen
 * reprocesada (queda la versión más nueva) o dos franjas complementarias de
 * igual versión (quedan las dos). Misma regla que `src/lib/ndvi-raster.ts`.
 */
export function agruparPasadas(escenas) {
  const grupos = new Map();
  for (const e of escenas) {
    const clave = `${e.fecha}_${e.id.slice(0, 3)}`;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(e);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, grupo]) => {
      const version = grupo.reduce((v, e) => (Number(e.version) > Number(v) ? e.version : v), '0');
      return {
        fecha: grupo[0].fecha,
        satelite: grupo[0].id.slice(0, 3),
        version,
        escenas: grupo.filter((e) => e.version === version),
      };
    });
}

/** Une las franjas de una misma pasada: manda el primer valor distinto de cero. */
export function unirFranjas(franjas) {
  const salida = Array.from(franjas[0]);
  for (const f of franjas.slice(1)) {
    for (let i = 0; i < salida.length; i++) if (salida[i] === 0) salida[i] = f[i];
  }
  return salida;
}

const redondear = (x) => Math.round(x * 10) / 10;

/** % del recuadro visto y, de lo visto, % que SCL clasifica como nieve. */
export function medirScl(scl) {
  let vistos = 0;
  let nieve = 0;
  for (const c of scl) {
    if (SCL_SIN_VISTA.has(c)) continue;
    vistos++;
    if (c === SCL_NIEVE) nieve++;
  }
  return {
    valido: redondear((vistos / scl.length) * 100),
    nieveScl: vistos ? redondear((nieve / vistos) * 100) : null,
  };
}

/** % de nieve por NDSI sobre los mismos píxeles vistos (reflectancia = DN × 1e-4). */
export function medirNdsi(scl, green, nir, swir) {
  let vistos = 0;
  let nieve = 0;
  for (let i = 0; i < scl.length; i++) {
    if (SCL_SIN_VISTA.has(scl[i]) || green[i] === 0 || swir[i] === 0 || nir[i] === 0) continue;
    vistos++;
    const ndsi = (green[i] - swir[i]) / (green[i] + swir[i]);
    if (ndsi > NDSI_UMBRAL && nir[i] * 1e-4 > NIR_MINIMO) nieve++;
  }
  return vistos ? redondear((nieve / vistos) * 100) : null;
}
