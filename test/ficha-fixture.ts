import type { Comparable, FichaPredio, PoligonoGeoJson } from '../src/lib/analisis-predio';

/** Ficha inventada para los tests del anexo; ningún dato es real. */

export const poligonoDePrueba: PoligonoGeoJson = {
  type: 'Polygon',
  coordinates: [
    [
      [-73.25, -39.82],
      [-73.24, -39.82],
      [-73.24, -39.81],
      [-73.25, -39.82],
    ],
  ],
};

export function comparableDePrueba(cambios: Partial<Comparable> = {}): Comparable {
  return {
    lat: -39.83,
    lng: -73.23,
    monto: 35_000_000,
    montoUf: 987,
    anio: 2024,
    comuna: 'Comuna de prueba',
    predio: 'Lote ñandú',
    superficie: 5000,
    rol: '100-1',
    destino: 'A',
    fechaEscritura: '2024-02-01',
    fechaInscripcion: '2024-03-05',
    fojas: '12v',
    numero: 34,
    conservador: 'Conservador de prueba',
    distanciaM: 850,
    ...cambios,
  };
}

export function fichaDePrueba(cambios: Partial<FichaPredio> = {}): FichaPredio {
  return {
    superficieHa: 10,
    perimetroM: 1300,
    centroide: { lat: -39.815, lng: -73.245 },
    comunas: {
      estado: 'ok',
      datos: [{ cut: '00000', comuna: 'Comuna de prueba', provincia: 'Provincia', region: 'Región', ha: 10, pct: 100 }],
    },
    limiteUrbano: { estado: 'ok', datos: { ha: 0, pct: 0, instrumentos: [] } },
    zonificacion: { estado: 'ok', datos: { zonas: [] } },
    areasProtegidas: { estado: 'ok', datos: { areas: [], masCercana: null } },
    comparables: {
      estado: 'ok',
      datos: {
        radioM: 5000,
        total: 2,
        porDestino: [
          {
            destino: 'A',
            n: 2,
            medianaPpm2: 1070,
            p25Ppm2: 323,
            p75Ppm2: 1750,
            medianaSuperficie: 23900,
            medianaMonto: 35_000_000,
            medianaMontoUf: 987,
          },
        ],
        puntos: [comparableDePrueba(), comparableDePrueba({ distanciaM: 0, lat: -39.815, lng: -73.245 })],
      },
    },
    relieve: {
      estado: 'ok',
      datos: {
        resolucionM: 30,
        celdas: 111,
        cotaMin: 5,
        cotaMax: 80,
        cotaMedia: 40,
        pendienteMedia: 12,
        pendienteMediana: 10,
        pctSobre30: 8,
        pctSobre45: 2,
        clases: [
          { clase: 'A', nombre: 'Plana', rango: '0–1 %', pct: 60 },
          { clase: 'H', nombre: 'Escarpada', rango: '45–60 %', pct: 40 },
        ],
      },
    },
    fuentes: [{ capa: 'comunas', fuente: 'SUBDERE DPA', licencia: null, descargado: '2026-10-26', cargado: null }],
    ...cambios,
  };
}
