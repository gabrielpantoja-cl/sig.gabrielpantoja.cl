import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { utmToLonLat } from '@/lib/coordenadas';
import { leerNieve } from '@/lib/nieve';
import { PAISAJES, centro, encuadreMercator, fechaLarga, paisajeEnMapa, paisajeMetadata } from '@/lib/paisajes';
import { parsePermalink } from '@/lib/permalink';

const publico = (ruta: string) => join(process.cwd(), 'public', ruta);
const nieve = PAISAJES.find((p) => p.tipo === 'nieve');
if (!nieve || nieve.tipo !== 'nieve') throw new Error('Falta el caso de nieve en PAISAJES');
const R = 6378137;
const merc = (lat: number, lon: number) => [
  (R * lon * Math.PI) / 180,
  R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];

describe('paisajes en el tiempo', () => {
  it.each(PAISAJES)('$id: recuadro, datos y miniatura existen y calzan', (p) => {
    const meta = JSON.parse(readFileSync(publico(p.datosUrl.replace('.json', '.meta.json')), 'utf8'));
    expect(p.recuadro).toEqual(meta.recuadro_utm);
    expect(meta.crs).toBe(`EPSG:327${p.zona}`);
    expect(existsSync(publico(p.miniatura))).toBe(true);
    if (p.tipo === 'nieve') {
      const datos = leerNieve(JSON.parse(readFileSync(publico(p.datosUrl), 'utf8')));
      for (const c of [...datos.cuadros, ...datos.video]) expect(existsSync(publico(c.src)), c.src).toBe(true);
    } else {
      expect(existsSync(publico(p.vista))).toBe(true);
      const datos = JSON.parse(readFileSync(publico(p.datosUrl), 'utf8'));
      expect(datos.meses.length).toBeGreaterThan(0);
    }
  });

  it('cada píxel del cuadro UTM cae en su lugar del mapa, a menos de un píxel', () => {
    const [ancho, alto] = [748, 1000];
    const { width, height, bounds: [[s, w], [n, e]], matriz: [a, b, c, d, tx, ty] } = encuadreMercator(nieve, ancho, alto);
    const [x0, y0] = merc(s, w);
    const [x1, y1] = merc(n, e);
    const [oeste, , , norte] = nieve.recuadro;
    for (const [i, j] of [[0, 0], [ancho, 0], [0, alto], [ancho, alto], [374, 500], [0, 500], [374, 0]]) {
      const [lon, lat] = utmToLonLat(oeste + i * 20, norte - j * 20, nieve.zona);
      const [x, y] = merc(lat, lon);
      const real = [((x - x0) / (x1 - x0)) * width, ((y1 - y) / (y1 - y0)) * height];
      const pintado = [a * i + c * j + tx, b * i + d * j + ty];
      expect(Math.hypot(real[0] - pintado[0], real[1] - pintado[1])).toBeLessThan(1);
    }
    // Sin el giro, las esquinas quedarían corridas varios píxeles.
    expect(Math.abs(b * ancho)).toBeGreaterThan(5);
  });

  it.each(PAISAJES)('$id: el enlace al mapa enciende la capa sobre el caso', (p) => {
    const { view, layers } = parsePermalink(paisajeEnMapa(p).slice(1), {
      layers: ['puntos'],
    } as never);
    expect(layers).toContain('paisajes');
    expect(view?.lng).toBeCloseTo(centro(p)[0], 4);
    expect(view?.lat).toBeCloseTo(centro(p)[1], 4);
  });

  it('el cajetín del PNG lleva la fecha de la imagen y la fuente', () => {
    const { details } = paisajeMetadata(nieve, { anio: 2026, fecha: '2026-11-28', nieve: 75.2, src: '', width: 1, height: 1 });
    expect(details).toContain('28 de noviembre de 2026');
    expect(details).toContain('Copernicus Sentinel');
    expect(fechaLarga('2026-01-02')).toBe('2 de enero de 2026');
  });
});
