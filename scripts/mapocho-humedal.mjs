/**
 * Lógica pura del capítulo «El corredor verde»: eje del río, kilómetro de cada
 * píxel y verde por tramo. Sin red ni archivos (`mapocho-humedal.test.mjs`).
 */

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Eje del río: el camino más corto entre dos puntos por la red de drenaje. La
 * capa de la DGA trae brazos paralelos y tramos repetidos; sumarlos todos da
 * casi cuatro veces el largo del río. `lineas` en metros; los vértices a menos
 * de `union` m se consideran el mismo.
 */
export function ejeMasCorto(lineas, desde, hasta, union = 15) {
  const nodos = [];
  const celdas = new Map();
  const nodo = (p) => {
    const cx = Math.floor(p[0] / union);
    const cy = Math.floor(p[1] / union);
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (const i of celdas.get(`${x},${y}`) ?? []) if (dist(nodos[i].p, p) <= union) return i;
      }
    }
    const clave = `${cx},${cy}`;
    if (!celdas.has(clave)) celdas.set(clave, []);
    celdas.get(clave).push(nodos.length);
    nodos.push({ p, vecinos: [] });
    return nodos.length - 1;
  };
  for (const linea of lineas) {
    for (let i = 1; i < linea.length; i++) {
      const a = nodo(linea[i - 1]);
      const b = nodo(linea[i]);
      if (a === b) continue;
      const d = dist(nodos[a].p, nodos[b].p);
      nodos[a].vecinos.push([b, d]);
      nodos[b].vecinos.push([a, d]);
    }
  }
  const cercano = (p) => nodos.reduce((m, n, i) => (dist(n.p, p) < dist(nodos[m].p, p) ? i : m), 0);
  const inicio = cercano(desde);
  const fin = cercano(hasta);
  const costo = new Array(nodos.length).fill(Infinity);
  const previo = new Array(nodos.length).fill(-1);
  const listo = new Array(nodos.length).fill(false);
  costo[inicio] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodos.length; i++) {
      if (!listo[i] && costo[i] < Infinity && (u < 0 || costo[i] < costo[u])) u = i;
    }
    if (u < 0) throw new Error('El eje del río no es continuo entre los dos puntos');
    if (u === fin) break;
    listo[u] = true;
    for (const [v, d] of nodos[u].vecinos) {
      if (costo[u] + d < costo[v]) {
        costo[v] = costo[u] + d;
        previo[v] = u;
      }
    }
  }
  const eje = [];
  for (let u = fin; u >= 0; u = previo[u]) eje.unshift(nodos[u].p);
  return eje;
}

/** Puntos cada `paso` metros a lo largo de una línea, con su distancia al inicio. */
export function puntosCada(linea, paso) {
  const salida = [{ m: 0, p: linea[0] }];
  let recorrido = 0;
  let proximo = paso;
  for (let i = 1; i < linea.length; i++) {
    const a = linea[i - 1];
    const b = linea[i];
    const d = dist(a, b);
    while (d > 0 && proximo <= recorrido + d) {
      const t = (proximo - recorrido) / d;
      salida.push({ m: proximo, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] });
      proximo += paso;
    }
    recorrido += d;
  }
  return salida;
}

/** Anillos (lon/lat) de todos los polígonos de un KML. */
export function anillosKml(kml) {
  return [...kml.matchAll(/<(?:outer|inner)BoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g)].map(([, c]) =>
    c.trim().split(/\s+/).map((v) => v.split(',').slice(0, 2).map(Number)));
}

const mediana = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];

/**
 * Lleva el eje al centro del cauce delineado en `anillos`. En la ciudad la capa
 * de la DGA corre hasta 110 m al sur del río real: sin esto la franja mediría
 * una ribera más que la otra. Cada corte transversal se mira a `alcance` m; el
 * desfase se suaviza por mediana (±`ventana` puntos) y donde no hay polígono se
 * interpola.
 */
export function centrarEje(puntos, anillos, alcance = 200, ventana = 12) {
  const desfases = puntos.map(({ p }, i) => {
    const n = normal(puntos, i);
    const cortes = [];
    for (const anillo of anillos) {
      for (let k = 1; k < anillo.length; k++) {
        const a = anillo[k - 1];
        const b = anillo[k];
        if (dist(a, p) > alcance + dist(a, b)) continue;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const det = dx * n[1] - dy * n[0];
        if (det === 0) continue;
        const ex = a[0] - p[0];
        const ey = a[1] - p[1];
        const o = (dx * ey - dy * ex) / det;
        const t = (n[0] * ey - n[1] * ex) / det;
        if (t >= 0 && t <= 1 && Math.abs(o) <= alcance) cortes.push(o);
      }
    }
    return cortes.length >= 2 ? (Math.min(...cortes) + Math.max(...cortes)) / 2 : null;
  });
  const suaves = desfases.map((_, i) => {
    const v = desfases.slice(Math.max(0, i - ventana), i + ventana + 1).filter((d) => d !== null);
    return v.length ? mediana(v) : null;
  });
  const conocidos = suaves.flatMap((d, i) => (d === null ? [] : [i]));
  const completo = suaves.map((d, i) => {
    if (d !== null) return d;
    const antes = conocidos.findLast((k) => k < i);
    const despues = conocidos.find((k) => k > i);
    if (antes === undefined || despues === undefined) return suaves[antes ?? despues] ?? 0;
    return suaves[antes] + ((suaves[despues] - suaves[antes]) * (i - antes)) / (despues - antes);
  });
  return puntos.map(({ p }, i) => {
    const n = normal(puntos, i);
    return [p[0] + n[0] * completo[i], p[1] + n[1] * completo[i]];
  });
}

/** Normal unitaria (a la izquierda del avance) con la dirección media de ±300 m. */
function normal(puntos, i, vecinos = 15) {
  const a = puntos[Math.max(0, i - vecinos)].p;
  const b = puntos[Math.min(puntos.length - 1, i + vecinos)].p;
  const l = dist(a, b) || 1;
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
}

/** Promedio móvil de ±`vecinos` puntos: quita el zigzag del centrado. */
export const suavizar = (linea, vecinos) =>
  linea.map((_, i) => {
    const v = linea.slice(Math.max(0, i - vecinos), i + vecinos + 1);
    return [0, 1].map((c) => v.reduce((s, p) => s + p[c], 0) / v.length);
  });

/**
 * Kilómetro (0, 1, 2…) del punto del eje más cercano a cada píxel; -1 fuera de
 * la franja de `radio` m. `recuadro` en m UTM, filas de norte a sur.
 */
export function kmPorPixel(puntos, [oeste, sur, este, norte], pixel, radio) {
  const w = (este - oeste) / pixel;
  const h = (norte - sur) / pixel;
  const km = new Int16Array(w * h).fill(-1);
  const cerca = new Float32Array(w * h).fill(Infinity);
  const r = Math.ceil(radio / pixel) + 1;
  for (const { m, p } of puntos) {
    const cx = Math.floor((p[0] - oeste) / pixel);
    const cy = Math.floor((norte - p[1]) / pixel);
    for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
        const d = Math.hypot(oeste + (x + 0.5) * pixel - p[0], norte - (y + 0.5) * pixel - p[1]);
        const i = y * w + x;
        if (d > radio || d >= cerca[i]) continue;
        cerca[i] = d;
        km[i] = Math.floor(m / 1000);
      }
    }
  }
  return km;
}

/** NDVI sobre el que un píxel de 20 m cuenta como vegetación activa. */
export const NDVI_VERDE = 0.4;
const SCL_SIN_VISTA = new Set([0, 1, 3, 8, 9, 10]);

/** Por kilómetro: % visto de la franja y, de lo visto, % con vegetación activa. */
export function verdePorKm(km, total, scl, red, nir) {
  const area = new Array(total).fill(0);
  const vistos = new Array(total).fill(0);
  const verdes = new Array(total).fill(0);
  for (let i = 0; i < km.length; i++) {
    const k = km[i];
    if (k < 0 || k >= total) continue;
    area[k]++;
    if (SCL_SIN_VISTA.has(scl[i]) || red[i] === 0 || nir[i] === 0) continue;
    vistos[k]++;
    if ((nir[i] - red[i]) / (nir[i] + red[i]) > NDVI_VERDE) verdes[k]++;
  }
  return area.map((a, k) => ({
    visto: a ? Math.round((vistos[k] / a) * 100) : 0,
    verde: vistos[k] ? Math.round((verdes[k] / vistos[k]) * 100) : null,
  }));
}

/** Fecha de cada mes: la más despejada y, a igualdad, la más cercana al día 15. */
export function fechaPorMes(fechas, vistoMinimo) {
  const meses = new Map();
  for (const f of fechas) {
    if (f.visto < vistoMinimo) continue;
    const mes = f.fecha.slice(0, 7);
    const dias = Math.abs(Number(f.fecha.slice(8)) - 15);
    const actual = meses.get(mes);
    if (!actual || f.visto > actual.f.visto || (f.visto === actual.f.visto && dias < actual.dias)) {
      meses.set(mes, { f, dias });
    }
  }
  return [...meses.values()].map((v) => v.f).sort((a, b) => a.fecha.localeCompare(b.fecha));
}
