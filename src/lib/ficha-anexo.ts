/**
 * Contenido del anexo PDF de la ficha del predio, sin saber nada de jsPDF:
 * textos y tablas ya formateados, listos para dibujar (`ficha-anexo-pdf.ts`).
 *
 * Reglas:
 * - Se arma solo con lo que ya respondió `/api/analisis/predio`.
 * - Una sección que no se pudo consultar se DICE; nunca se omite en silencio.
 * - Las columnas de cada comparable se listan una a una (lista blanca): son las
 *   de `Comparable`, sin PII.
 */

import type { Comparable, FichaPredio, PoligonoGeoJson, Seccion } from '@/lib/analisis-predio';
import { formatoGrados, lecturaCursor } from '@/lib/coordenadas';
import { AVISO_FICHA } from '@/lib/ficha-export';
import { clp, ha, pct, porHa, ppm2 } from '@/lib/ficha-formato';
import { destinoLabel } from '@/lib/hexbins';
import { IPT_DISCLAIMER } from '@/lib/ipt';
import { formatoDistancia, formatoSuperficie } from '@/lib/medicion';
import {
  RELIEVE_ATTRIBUTION,
  RELIEVE_DESCARGO,
  RELIEVE_DESCARGO_LICENCIA,
} from '@/lib/relieve';

export const SIN_CAPA = 'Capa aún no cargada en la base de análisis.';
export const CON_ERROR = 'No se pudo consultar esta capa al generar la ficha.';
export const AVISO_DATUM =
  'Polígono ingresado por vértices UTM, leídos como WGS84 / SIRGAS-Chile. Un plano antiguo en PSAD56 o SAD69 queda desplazado unos 200-400 m.';
export const FUENTE_CBR =
  'Transacciones: elaboración propia sobre registros públicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raíces, georreferenciados.';

export interface TablaAnexo {
  titulo: string;
  columnas: string[];
  filas: string[][];
  /** Índices de las columnas que se alinean a la derecha. */
  numericas: number[];
  /** Explica la tabla o por qué viene vacía. */
  nota: string | null;
}

export interface Anexo {
  titulo: string;
  encabezado: string[];
  /** Pares «campo, valor» de la primera página. */
  resumen: [string, string][];
  pendientes: TablaAnexo;
  porDestino: TablaAnexo;
  detalle: TablaAnexo;
  fuentes: string[];
  avisos: string[];
  pie: string;
}

export interface OpcionesAnexo {
  /** De dónde salió el polígono («Polígono dibujado», «KML · Lote 3»…). */
  origen: string;
  version: string;
  generado: Date;
  /** Superficie del predio cuando el filtro «solo superficie similar» estaba activo. */
  superficieSimilarHa?: number | null;
  /** El polígono se ingresó por vértices UTM: se agrega la advertencia de datum. */
  desdeUtm?: boolean;
}

const dos = (n: number) => String(n).padStart(2, '0');
const entero = (v: number) => Math.round(v).toLocaleString('es-CL');
const numero = (v: number | null) => (v === null ? '—' : entero(v));
const texto = (v: string | null) => v ?? '—';
/** «2024-03-05» → «05-03-2024», sin pasar por `Date` (correría de día por zona). */
const fecha = (v: string | null) => {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : texto(v);
};

export function fechaHoraAnexo(d: Date): string {
  return `${dos(d.getDate())}-${dos(d.getMonth() + 1)}-${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** Sin datos del predio en el nombre: el archivo se adjunta y se comparte. */
export function nombreAnexo(d: Date): string {
  return `anexo-predio-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}.pdf`;
}

/** [[sur, oeste], [norte, este]] del predio y sus comparables, para encuadrar el mapa. */
export function extensionAnexo(
  geometry: PoligonoGeoJson,
  ficha: FichaPredio,
): [[number, number], [number, number]] {
  let sur = 90;
  let oeste = 180;
  let norte = -90;
  let este = -180;
  const sumar = (lng: number, lat: number) => {
    sur = Math.min(sur, lat);
    norte = Math.max(norte, lat);
    oeste = Math.min(oeste, lng);
    este = Math.max(este, lng);
  };
  const poligonos = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const anillos of poligonos) for (const [lng, lat] of anillos[0] ?? []) sumar(lng, lat);
  if (ficha.comparables.estado === 'ok') {
    for (const p of ficha.comparables.datos.puntos) sumar(p.lng, p.lat);
  }
  return [
    [sur, oeste],
    [norte, este],
  ];
}

function segun<T>(seccion: Seccion<T>, ok: (datos: T) => string): string {
  if (seccion.estado === 'ok') return ok(seccion.datos);
  return seccion.estado === 'sin-capa' ? SIN_CAPA : CON_ERROR;
}

function resumen(ficha: FichaPredio, opciones: OpcionesAnexo): [string, string][] {
  const { lat, lng } = ficha.centroide;
  return [
    ['Superficie', formatoSuperficie(ficha.superficieHa * 10_000)],
    ['Perímetro', formatoDistancia(ficha.perimetroM)],
    ['Punto interior (WGS84)', `${formatoGrados(lat)}  ${formatoGrados(lng)}`],
    ['Punto interior (UTM)', lecturaCursor(lat, lng).utm],
    [
      'Comuna',
      segun(ficha.comunas, (comunas) =>
        comunas.length === 0
          ? 'Fuera de los límites comunales.'
          : comunas
              .map((c) => `${texto(c.comuna)} (${texto(c.provincia)}, ${texto(c.region)}): ${ha(c.ha)}, ${pct(c.pct)}`)
              .join('\n'),
      ),
    ],
    [
      'Límite urbano (PRC)',
      segun(ficha.limiteUrbano, (u) =>
        u.instrumentos.length === 0
          ? 'Fuera de todo límite urbano: suelo rural.'
          : [
              `${pct(u.pct)} dentro (${ha(u.ha)})`,
              ...u.instrumentos.map(
                (i) =>
                  `${i.instrumento ?? 'Instrumento'} ${i.nombre ?? ''}${i.publicacionDo ? `, D.O. ${fecha(i.publicacionDo)}` : ''}`,
              ),
            ].join('\n'),
      ),
    ],
    [
      'Plan regulador (MINVU)',
      segun(ficha.zonificacion, (z) =>
        z.zonas.length === 0
          ? 'Sin zona de plan regulador en los datos del MINVU.'
          : [
              ...z.zonas.map(
                (x) =>
                  `${x.zona ?? 'Sin código'} (${x.instrumento}): ${ha(x.ha)}, ${pct(x.pct)}` +
                  (x.norma
                    ? `. Subdivisión mínima ${entero(x.norma.sdpmM2)} m² (ordenanza pág. ${x.norma.pagina}), hasta ${x.lotes} lote(s) por superficie`
                    : ''),
              ),
              IPT_DISCLAIMER,
            ].join('\n'),
      ),
    ],
    [
      'Áreas protegidas (RNAP)',
      segun(ficha.areasProtegidas, (a) => {
        if (a.areas.length > 0) {
          return a.areas
            .map((x) => `${texto(x.nombre)} (${texto(x.designacion)}): ${ha(x.ha)}, ${pct(x.pct)}`)
            .join('\n');
        }
        const c = a.masCercana;
        return c
          ? `Ninguna toca el predio. La más cercana: ${texto(c.nombre)} (${texto(c.designacion)}), a ${formatoDistancia(c.distanciaM)}.`
          : 'Ninguna toca el predio.';
      }),
    ],
    [
      'Relieve',
      segun(ficha.relieve, (r) =>
        r === null
          ? 'Sin datos de elevación: el predio es mar o más chico que una celda de 30 m.'
          : [
              `Pendiente media ${pct(r.pendienteMedia)}, mediana ${pct(r.pendienteMediana)}`,
              `Superficie con 30 % o más: ${pct(r.pctSobre30)}; con 45 % o más: ${pct(r.pctSobre45)}`,
              `Cota ${entero(r.cotaMin)} a ${entero(r.cotaMax)} m (media ${entero(r.cotaMedia)} m), celda de ${entero(r.resolucionM)} m`,
              ...(r.pctSobre45 > 0
                ? ['Sobre 45 % el bosque nativo es «de conservación y protección» (Ley 20.283, art. 2 N° 5).']
                : []),
            ].join('\n'),
      ),
    ],
    [
      'Transacciones cercanas',
      segun(ficha.comparables, (c) => {
        const base =
          c.total === 0
            ? `Sin inscripciones geolocalizadas a menos de ${formatoDistancia(c.radioM)}.`
            : `${entero(c.total)} inscripciones a menos de ${formatoDistancia(c.radioM)}.`;
        const similar = opciones.superficieSimilarHa;
        return similar
          ? `${base}\nSolo superficie similar: ${ha(similar / 2)} a ${ha(similar * 2)}.`
          : `${base}\nSin filtro de superficie.`;
      }),
    ],
  ];
}

function tablaPendientes(ficha: FichaPredio): TablaAnexo {
  const r = ficha.relieve.estado === 'ok' ? ficha.relieve.datos : null;
  return {
    titulo: 'Pendiente por clase SAG',
    columnas: ['Clase', 'Descripción', 'Rango', 'Superficie', '% del predio'],
    filas: (r?.clases ?? [])
      .filter((c) => c.pct > 0)
      // El % es sobre las celdas del DEM; las hectáreas salen de la superficie geodésica.
      .map((c) => [c.clase, c.nombre, c.rango, ha((ficha.superficieHa * c.pct) / 100), pct(c.pct)]),
    numericas: [3, 4],
    nota: r
      ? `Hectáreas estimadas aplicando cada porcentaje a la superficie del predio. Celda de ${entero(r.resolucionM)} m.`
      : ficha.relieve.estado === 'ok'
        ? 'Sin datos de elevación para este predio.'
        : CON_ERROR,
  };
}

function tablaPorDestino(ficha: FichaPredio): TablaAnexo {
  const datos = ficha.comparables.estado === 'ok' ? ficha.comparables.datos : null;
  return {
    titulo: 'Transacciones cercanas por destino SII',
    columnas: [
      'Destino',
      'n',
      'Mediana',
      'P25',
      'P75',
      'Sup. mediana (m²)',
      'Monto mediano (UF)',
      'Monto mediano ($)',
    ],
    filas: (datos?.porDestino ?? []).map((d) => {
      const enHa = porHa(d.medianaPpm2);
      return [
        d.destino ? destinoLabel(d.destino) : 'Sin destino',
        entero(d.n),
        ppm2(d.medianaPpm2, enHa),
        ppm2(d.p25Ppm2, enHa),
        ppm2(d.p75Ppm2, enHa),
        numero(d.medianaSuperficie),
        numero(d.medianaMontoUf),
        clp(d.medianaMonto),
      ];
    }),
    numericas: [1, 2, 3, 4, 5, 6, 7],
    nota: !datos
      ? segun(ficha.comparables, () => '')
      : datos.porDestino.length === 0
        ? 'Sin inscripciones en el radio.'
        : 'Valor unitario en $/m², o en $/ha cuando la mediana es de suelo agrícola. Las medianas van por destino: mezclarlos no tiene sentido.',
  };
}

const filaComparable = (p: Comparable, i: number): string[] => [
  String(i + 1),
  p.distanciaM > 0 ? formatoDistancia(p.distanciaM) : 'en el predio',
  fecha(p.fechaInscripcion),
  p.anio === null ? '—' : String(p.anio),
  p.destino ? destinoLabel(p.destino) : '—',
  texto(p.comuna),
  texto(p.predio),
  numero(p.superficie),
  numero(p.montoUf),
  clp(p.monto),
  clp(p.monto !== null && p.superficie ? p.monto / p.superficie : null),
  texto(p.rol),
  texto(p.fojas),
  p.numero === null ? '—' : String(p.numero),
  texto(p.conservador),
];

function tablaDetalle(ficha: FichaPredio): TablaAnexo {
  const datos = ficha.comparables.estado === 'ok' ? ficha.comparables.datos : null;
  const puntos = datos ? [...datos.puntos].sort((a, b) => a.distanciaM - b.distanciaM) : [];
  return {
    titulo: 'Detalle de las transacciones más cercanas',
    columnas: [
      '#',
      'Distancia',
      'Inscripción',
      'Año',
      'Destino',
      'Comuna',
      'Predio',
      'Sup. (m²)',
      'UF',
      '$',
      '$/m²',
      'ROL',
      'Fojas',
      'N°',
      'Conservador',
    ],
    filas: puntos.map(filaComparable),
    numericas: [0, 1, 7, 8, 9, 10],
    nota: !datos
      ? segun(ficha.comparables, () => '')
      : puntos.length === 0
        ? 'Sin inscripciones en el radio.'
        : `${entero(puntos.length)} de ${entero(datos.total)} inscripciones del radio, ordenadas por distancia.`,
  };
}

export function fichaAAnexo(ficha: FichaPredio, opciones: OpcionesAnexo): Anexo {
  const generado = fechaHoraAnexo(opciones.generado);
  return {
    titulo: 'Anexo: ficha del predio',
    encabezado: [
      ...(opciones.origen ? [`Origen del polígono: ${opciones.origen}`] : []),
      `Generado el ${generado} con sig.gabrielpantoja.cl v${opciones.version}`,
    ],
    resumen: resumen(ficha, opciones),
    pendientes: tablaPendientes(ficha),
    porDestino: tablaPorDestino(ficha),
    detalle: tablaDetalle(ficha),
    fuentes: [
      ...ficha.fuentes.map((f) => {
        const datos = [
          f.descargado ? `descarga ${fecha(f.descargado)}` : '',
          f.licencia ? `licencia: ${f.licencia}` : '',
        ].filter(Boolean);
        return datos.length > 0 ? `${f.fuente} (${datos.join('; ')})` : f.fuente;
      }),
      FUENTE_CBR,
      `Relieve: ${RELIEVE_ATTRIBUTION}.`,
    ],
    avisos: [
      AVISO_FICHA,
      'Las capas oficiales son referenciales; para uso normativo remitirse a la fuente original.',
      ...(opciones.desdeUtm ? [AVISO_DATUM] : []),
      RELIEVE_DESCARGO,
      RELIEVE_DESCARGO_LICENCIA,
    ],
    pie: `sig.gabrielpantoja.cl · v${opciones.version} · generado ${generado}`,
  };
}
