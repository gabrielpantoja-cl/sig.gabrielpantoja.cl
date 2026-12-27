import type { Conservador, MapPoint } from '@/lib/types';
import type { OrigenPunto } from '@/lib/transacciones-manifest';
import { CONSERVADORES_ATTRIBUTION, CONSERVADORES_COLOR, comoLlegarUrl } from '@/lib/conservadores';
import { categoryColor, type ProtectedAreaProps } from '@/lib/protected-areas';
import { URBAN_LIMIT_ATTRIBUTION, URBAN_LIMIT_COLOR, type UrbanLimitProps } from '@/lib/urban-limit';
import { isHexColor, kmlDisplayName, kmlPropText, type KmlFeatureProps, type KmlLayer } from '@/lib/kml';
import { COMUNAS_ATTRIBUTION, COMUNAS_COLOR, type ComunaProps } from '@/lib/comunas';
import { RED_VIAL_ATTRIBUTION, ROAD_CLASS_GROUPS, roadClassGroup, type RedVialProps } from '@/lib/red-vial';
import {
  DRENAJE_TYPE_GROUPS,
  RED_DRENAJE_ATTRIBUTION,
  drenajeType,
  type RedDrenajeProps,
} from '@/lib/red-drenaje';
import {
  LINEAS_TRANSMISION_ATTRIBUTION,
  LINEAS_TRANSMISION_DISCLAIMER,
  TENSION_GROUPS,
  tensionGroup,
  type LineaTransmisionProps,
} from '@/lib/lineas-transmision';
import {
  ACTIVIDAD_GROUPS,
  RED_FERROVIARIA_ATTRIBUTION,
  RED_FERROVIARIA_DISCLAIMER,
  actividadGroup,
  type RedFerroviariaProps,
} from '@/lib/red-ferroviaria';
import {
  CATASTRO_FRUTICOLA_ATTRIBUTION,
  VINTAGE_HINT,
  VINTAGE_LABEL,
  especieColor,
  regionLabel,
  speciesList,
  type CatastroFruticolaProps,
} from '@/lib/catastro-fruticola';
import { VEGETACIONAL_ATTRIBUTION, speciesPairs, type VegetacionalProps } from '@/lib/vegetacional';
import { destinoLabel, fmtValorM2, hexEdgeLabel, unidadM2Label, type HexbinMeta, type HexbinProps } from '@/lib/hexbins';
import { SUELOS_ATTRIBUTION, suelosClassColor } from '@/lib/suelos';
import {
  clasePendiente,
  formatoCota,
  formatoExposicion,
  formatoPendiente,
  type RelievePunto,
} from '@/lib/relieve';
import {
  PROPIEDADES_RURALES_ATTRIBUTION,
  PROPIEDADES_RURALES_COLOR,
  PROPIEDADES_RURALES_DISCLAIMER,
} from '@/lib/propiedades-rurales';
import type { ConsultaSeccion } from '@/lib/consulta-punto';
import { IPT_ATTRIBUTION, IPT_DISCLAIMER, type IptPoligono, type IptPuntoResult } from '@/lib/ipt';
import {
  HUMEDALES_ATTRIBUTION,
  HUMEDALES_DISCLAIMER,
  HUMEDALES_URBANOS_COLOR,
  humedalClassColor,
  type HumedalIdentifyResult,
} from '@/lib/humedales';

/**
 * HTML de los popups del mapa. Leaflet inyecta el string tal cual con
 * `innerHTML`, así que TODO valor que venga de datos (Neon, GeoJSON oficiales,
 * KML del usuario, servicios ArcGIS) pasa por `esc()` antes de entrar, y las
 * URLs además por `safeHref()`. Son funciones puras: se testean sin Leaflet
 * (`map-popups.test.ts`).
 */

export const formatCLP = (value: number | null): string =>
  value == null
    ? 'Monto no informado'
    : new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: 'CLP',
        maximumFractionDigits: 0,
      }).format(value);

const formatUF = (value: number): string =>
  `UF ${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(value)}`;

/**
 * Monto del popup en la unidad en que se informó: pesos si hay `monto`, UF si
 * solo hay `montoUf`. Nunca convierte UF a pesos (la UF guardada puede venir
 * redondeada y daría una cifra precisa pero falsa). Con ambos, la UF va como
 * línea secundaria porque la base no registra cuál fue el precio original.
 */
export function formatMontoInformado(
  monto: number | null,
  montoUf: number | null | undefined,
): { principal: string; secundario: string | null } {
  const uf = montoUf != null && Number.isFinite(montoUf) ? montoUf : null;
  if (monto != null) return { principal: formatCLP(monto), secundario: uf != null ? formatUF(uf) : null };
  if (uf != null) return { principal: formatUF(uf), secundario: null };
  return { principal: formatCLP(null), secundario: null };
}

/**
 * Formatea una fecha calendario ISO sin crear un `Date`, para no desplazarla
 * por zona horaria.
 */
export const formatDateCL = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
};

export const esc = (s: string | null): string =>
  (s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * Solo enlaces http(s). `esc()` evita romper el atributo, pero no impide un
 * `javascript:` o `data:` que el navegador ejecutaría al hacer clic.
 */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Filas etiqueta/valor del cuerpo de un popup. Los valores ya vienen escapados. */
function popupRows(rows: [string, string][]): string {
  return rows
    .map(
      ([key, value]) =>
        `<tr>` +
        `<td style="opacity:.55;padding:1px 8px 1px 0;white-space:nowrap;vertical-align:top">${key}</td>` +
        `<td style="vertical-align:top">${value}</td>` +
        `</tr>`,
    )
    .join('');
}

/**
 * Popup HTML for a single transaction. Leads with the predio/comuna and price,
 * then the CBR registry citation, its two independent legal dates when known,
 * the conservador it belongs to and the remaining public attributes.
 * El código de destino SII se omite a propósito: aporta poco al perito fuera
 * del informe catastral y compite con la fecha de la escritura, que es la
 * pieza temporal clave para el cruce de inscripciones.
 */
/**
 * Línea de origen y calidad del punto (solo desde las teselas, que la traen).
 * En público la fuente oficial se cita solo como «SII».
 */
export function lineaOrigen(o: OrigenPunto | undefined): string | null {
  if (!o) return null;
  const base = o.fuente === 'curada'
    ? 'Registro curado'
    : o.calidad === 0
      ? 'SII · precio contrastado con el avalúo fiscal'
      : 'SII · precio sin contraste con el avalúo';
  return o.corregida ? `${base} · con corrección` : base;
}

export function buildPopup(p: MapPoint & { origen?: OrigenPunto }): string {
  const cite = [
    p.fojas ? `Fojas ${esc(p.fojas)}` : null,
    p.numero != null ? `N° ${p.numero}` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const inscripcion = cite
    ? [cite, p.anio != null ? `Año ${p.anio}` : null].filter(Boolean).join(' · ')
    : p.anio != null
      ? `Año ${p.anio}`
      : null;

  const rows: [string, string][] = [];
  if (inscripcion) rows.push(['Inscripción', inscripcion]);
  if (p.conservador) rows.push(['Conservador', `CBR ${esc(p.conservador)}`]);
  if (p.rol) rows.push(['ROL', esc(p.rol)]);
  if (p.superficie) rows.push(['Superficie de terreno', `${p.superficie.toLocaleString('es-CL')} m²`]);
  const fechaIns = formatDateCL(p.fechaInscripcion);
  if (fechaIns) rows.push(['Fecha de inscripción', fechaIns]);
  const fechaEsc = formatDateCL(p.fechaEscritura);
  if (fechaEsc) rows.push(['Fecha de escritura', fechaEsc]);

  if (p.origen?.edificio) rows.push(['Ubicación', 'edificio']);

  const origen = lineaOrigen(p.origen);
  if (origen) rows.push(['Origen', esc(origen)]);

  const body = popupRows(rows);
  const monto = formatMontoInformado(p.monto, p.montoUf);

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(p.predio || p.comuna)}</div>` +
    (p.predio
      ? `<div style="opacity:.6;margin-bottom:.35rem">${esc(p.comuna)}</div>`
      : `<div style="margin-bottom:.35rem"></div>`) +
    `<div style="font-weight:600;font-size:1rem;color:hsl(153 28% 30%);margin-bottom:${monto.secundario ? '0' : '.4rem'}">${monto.principal}</div>` +
    (monto.secundario
      ? `<div style="opacity:.6;margin-bottom:.4rem">${monto.secundario}</div>`
      : '') +
    `<table style="border-collapse:collapse">${body}</table>` +
    `</div>`
  );
}

/** Correo con forma plausible: se enlaza con `mailto:`; si no, solo texto. */
const EMAIL_RE = /^[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]+$/;

/** Sitio web de la tabla: puede venir sin esquema; solo se enlaza http(s). */
function siteHref(url: string): string | null {
  return safeHref(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`);
}

const LINK_STYLE = `color:${CONSERVADORES_COLOR};text-decoration:underline`;

/**
 * Popup de una oficina de Conservador de Bienes Raíces: cómo ubicarla y
 * contactarla, qué comunas atiende y un enlace «Cómo llegar». El sitio web se
 * enlaza tal cual viene de la tabla (algunos están caídos; no se verifican en
 * runtime), siempre en pestaña nueva y sin `opener`.
 */
export function buildConservadorPopup(c: Conservador): string {
  const rows: [string, string][] = [];
  if (c.direccion) rows.push(['Dirección', esc(c.direccion)]);
  const lugar = [c.comuna, c.region].filter(Boolean).map((v) => esc(v)).join(' · ');
  if (lugar) rows.push(['Comuna', lugar]);
  if (c.telefono) {
    // La tabla puede traer varios números en un campo («632 213219, 632 213723»):
    // un enlace `tel:` por número, nunca los dígitos de todos fundidos.
    const phones = c.telefono.split(/\s*[,;/]\s*|\s+y\s+/).filter(Boolean).map((phone) => {
      const tel = phone.replace(/[^\d+]/g, '');
      return tel.length >= 6 ? `<a href="tel:${esc(tel)}" style="${LINK_STYLE}">${esc(phone)}</a>` : esc(phone);
    });
    rows.push(['Teléfono', phones.join(', ')]);
  }
  if (c.email) {
    rows.push(['Email', EMAIL_RE.test(c.email)
      ? `<a href="mailto:${esc(c.email)}" style="${LINK_STYLE}">${esc(c.email)}</a>`
      : esc(c.email)]);
  }
  if (c.sitioWeb) {
    const href = siteHref(c.sitioWeb);
    rows.push(['Sitio web', href
      ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" style="${LINK_STYLE};word-break:break-all">${esc(c.sitioWeb)}</a>`
      : esc(c.sitioWeb)]);
  }

  const comunas = c.jurisdiccion.length
    ? `<div style="margin-top:.45rem"><div style="opacity:.55">Jurisdicción (${c.jurisdiccion.length} ${c.jurisdiccion.length === 1 ? 'comuna' : 'comunas'})</div>` +
      `<div>${c.jurisdiccion.map((n) => esc(n)).join(', ')}</div>` +
      (c.jurisdiccion_cut.length === 0
        ? `<div style="font-size:.66rem;opacity:.55">Sin códigos CUT asociados: no se resalta en el mapa.</div>`
        : '') +
      `</div>`
    : '';

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:220px;max-width:300px">` +
    `<div style="font-weight:600;font-size:0.92rem">Conservador de Bienes Raíces de ${esc(c.nombre)}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${CONSERVADORES_COLOR}">CBR ${esc(c.nombre)}</div>` +
    `<table style="border-collapse:collapse">${popupRows(rows)}</table>` +
    comunas +
    `<div style="margin-top:.5rem"><a href="${esc(comoLlegarUrl(c.lat, c.lng))}" target="_blank" rel="noopener noreferrer" ` +
    `style="${LINK_STYLE};font-weight:600;font-size:0.75rem">Cómo llegar →</a></div>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">${CONSERVADORES_ATTRIBUTION} · jurisdicción referencial</div>` +
    `</div>`
  );
}

const fmtHa = (ha: number | null): string =>
  ha == null ? '—' : `${ha.toLocaleString('es-CL', { maximumFractionDigits: 1 })} ha`;

/**
 * Popup de un área protegida. Lidera con el nombre y la categoría legal
 * (coloreada según la designación), luego región y superficie, y enlaza a la
 * ficha oficial en SIMBIO cuando el dato la incluye.
 */
export function buildProtectedPopup(props: ProtectedAreaProps): string {
  const cat = props.designacion_ap ?? 'Área protegida';
  const color = categoryColor(props.designacion_ap);
  const rows: [string, string][] = [];
  if (props.region) rows.push(['Región', esc(props.region)]);
  rows.push(['Superficie', fmtHa(props.ha)]);
  if (props.cod_rnap) rows.push(['Código RNAP', esc(props.cod_rnap)]);

  const body = popupRows(rows);

  const href = safeHref(props.url_fuente);
  const ficha = href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" ` +
      `style="color:hsl(153 28% 30%);font-size:0.72rem;text-decoration:underline">Ver ficha oficial →</a>`
    : '';

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(props.nombre_ap || cat)}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${color}">${esc(cat)}</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.45rem">${ficha}</div>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">© MMA · Registro Nacional de Áreas Protegidas · CC0</div>` +
    `</div>`
  );
}

/**
 * Popup de un límite urbano (PRC). Lidera con el nombre del instrumento y la
 * comuna, luego el tipo, el administrador y la publicación en el Diario
 * Oficial que le da vigencia normativa.
 */
export function buildUrbanLimitPopup(props: UrbanLimitProps): string {
  // La fuente MINVU trae strings vacíos o con espacios en vez de null.
  const val = (s: string | null): string => (s ?? '').trim();
  const title = val(props.NOM) || [val(props.INSTRUM) || 'Límite urbano', val(props.COM)].filter(Boolean).join(' — ');

  const publicacion = [
    val(props.T_DO) ? esc(val(props.T_DO)) : null,
    val(props.N_DO) ? `N° ${esc(val(props.N_DO))}` : null,
    val(props.P_DO) ? esc(val(props.P_DO)) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const rows: [string, string][] = [];
  if (val(props.COM)) rows.push(['Comuna', esc(val(props.COM))]);
  if (val(props.INSTRUM)) rows.push(['Instrumento', esc(val(props.INSTRUM))]);
  if (val(props.ADMIN)) rows.push(['Administrador', esc(val(props.ADMIN))]);
  if (publicacion) rows.push(['Publicación D.O.', publicacion]);

  const body = popupRows(rows);

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(title)}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${URBAN_LIMIT_COLOR}">Límite urbano</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">${URBAN_LIMIT_ATTRIBUTION}</div>` +
    `</div>`
  );
}

/**
 * Popup de una comuna (DPA 2023). Lidera con el nombre de la comuna, luego la
 * jerarquía administrativa (provincia, región), el código único territorial
 * (CUT) y la superficie oficial, cerrando con la cita a SUBDERE/geoportal.cl.
 */
export function buildComunaPopup(props: ComunaProps): string {
  const rows: [string, string][] = [];
  if (props.PROVINCIA) rows.push(['Provincia', esc(props.PROVINCIA)]);
  if (props.REGION) rows.push(['Región', esc(props.REGION)]);
  if (props.CUT_COM) rows.push(['Código CUT', esc(props.CUT_COM)]);
  if (props.SUPERFICIE != null)
    rows.push([
      'Superficie',
      `${Number(props.SUPERFICIE).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km²`,
    ]);

  const body = popupRows(rows);

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(props.COMUNA || 'Comuna')}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${COMUNAS_COLOR}">Límite comunal · DPA 2023</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">${COMUNAS_ATTRIBUTION} · límites referenciales</div>` +
    `</div>`
  );
}

/**
 * Popup de un tramo de la Red Caminera (Dirección de Vialidad, MOP). Lidera
 * con la toponimia oficial del camino y el ROL de Vialidad (la razón de ser de
 * la capa: el nombre oficial suele diferir del de Google/OSM), luego la
 * clasificación funcional, la carpeta y si está concesionado, cerrando con la
 * cita a la fuente.
 */
export function buildRedVialPopup(props: RedVialProps): string {
  const group = ROAD_CLASS_GROUPS[roadClassGroup(props.CLASIFICACION)];

  const rows: [string, string][] = [];
  if (props.CLASIFICACION) rows.push(['Clasificación', esc(props.CLASIFICACION)]);
  if (props.CARPETA) rows.push(['Carpeta', esc(props.CARPETA)]);
  if (props.CONCESIONADO) rows.push(['Concesionado', esc(props.CONCESIONADO)]);

  const body = popupRows(rows);

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(props.NOMBRE_CAMINO || 'Camino sin nombre informado')}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${group.color}">` +
    `${props.ROL ? `ROL ${esc(props.ROL)}` : 'Red Vial MOP'}</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">${RED_VIAL_ATTRIBUTION} · trazado referencial</div>` +
    `</div>`
  );
}

/**
 * Popup de un cauce de la Red de Drenaje (DGA, MOP). Lidera con el nombre
 * oficial del cauce (la razón de ser de la capa: los topónimos hidrográficos
 * suelen diferir entre SIGs), luego el tipo (Río/Estero) coloreado y la
 * jerarquía BNA (cuenca → subcuenca → subsubcuenca) que permite encadenar
 * con las capas de cuencas cuando se integren, cerrando con la cita a la DGA.
 */
export function buildRedDrenajePopup(props: RedDrenajeProps): string {
  const group = DRENAJE_TYPE_GROUPS[drenajeType(props)];

  const rows: [string, string][] = [];
  if (props.COD_CUEN) rows.push(['Cuenca BNA', esc(props.COD_CUEN)]);
  if (props.COD_SUBC) rows.push(['Subcuenca', esc(props.COD_SUBC)]);
  if (props.COD_SSUBC) rows.push(['Subsubcuenca', esc(props.COD_SSUBC)]);
  if (props.NOM_REG) rows.push(['Región', esc(props.NOM_REG)]);

  const body = popupRows(rows);

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:200px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(props.NOMBRE || 'Cauce sin nombre informado')}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${group.color}">` +
    `${group.label}</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">${RED_DRENAJE_ATTRIBUTION} · trazado referencial</div>` +
    `</div>`
  );
}

/** Popup de un tramo ferroviario de la BCN. La fuente no trae nombre de línea
 * ni operador: solo si el tramo estaba activo en 2016 y su largo. */
export function buildRedFerroviariaPopup(props: RedFerroviariaProps): string {
  const group = ACTIVIDAD_GROUPS[actividadGroup(props.Activ_2016)];
  const rows: [string, string][] = [];
  const largo = Number(props.Largo_Km);
  if (props.Largo_Km != null && Number.isFinite(largo)) {
    rows.push(['Largo del tramo', `${largo.toLocaleString('es-CL', { maximumFractionDigits: 2 })} km`]);
  }

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">Línea férrea</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${group.color}">${group.label}</div>` +
    `<table style="border-collapse:collapse">${popupRows(rows)}</table>` +
    `<div style="margin-top:.4rem;font-size:0.62rem;opacity:.55">${RED_FERROVIARIA_ATTRIBUTION}. ` +
    `La actividad es la de 2016, no el estado actual.</div>` +
    `<div style="margin-top:.2rem;font-size:0.62rem;font-weight:600;opacity:.7">${RED_FERROVIARIA_DISCLAIMER}</div>` +
    `</div>`
  );
}

/** Popup de un tramo eléctrico oficial. La geometría representa el eje
 * cartográfico de la línea, nunca la faja jurídica de una servidumbre. */
export function buildLineaTransmisionPopup(props: LineaTransmisionProps): string {
  const group = TENSION_GROUPS[tensionGroup(props.TENSION_KV)];
  const rows: [string, string][] = [];
  if (props.NOMBRE && props.NOMBRE !== props.TRAMO) rows.push(['Línea', esc(props.NOMBRE)]);
  if (props.CIRCUITO) rows.push(['Circuito', esc(props.CIRCUITO)]);
  if (props.TENSION_KV != null) {
    rows.push(['Tensión nominal', `${Number(props.TENSION_KV).toLocaleString('es-CL')} kV`]);
  }
  if (props.ESTADO) rows.push(['Estado', esc(props.ESTADO)]);
  if (props.PROPIEDAD) rows.push(['Propietario de la línea', esc(props.PROPIEDAD)]);
  if (props.LONG_KM != null) {
    rows.push(['Longitud informada', `${Number(props.LONG_KM).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`]);
  }
  const operacion = formatDateCL(props.F_OPERACIO);
  if (operacion) rows.push(['Entrada en operación', operacion]);
  if (props.SIST_ELECT) rows.push(['Sistema eléctrico', esc(props.SIST_ELECT)]);
  if (props.RCA && !/^S\/?I$/i.test(props.RCA.trim())) rows.push(['RCA', esc(props.RCA)]);
  const actualizacion = formatDateCL(props.FECH_ACT);
  if (actualizacion) rows.push(['Actualización de la fuente', actualizacion]);

  const body = popupRows(rows);

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:230px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(props.TRAMO || props.NOMBRE || 'Tramo sin nombre informado')}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${group.color}">${group.label}</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.4rem;font-size:0.62rem;opacity:.55">${LINEAS_TRANSMISION_ATTRIBUTION}.</div>` +
    `<div style="margin-top:.2rem;font-size:0.62rem;font-weight:600;opacity:.7">${LINEAS_TRANSMISION_DISCLAIMER}</div>` +
    `</div>`
  );
}

/**
 * Popup de un productor frutícola (CIREN-ODEPA, IDE Minagri). Lidera con el
 * ROL del predio (el mismo campo con el que el perito busca una transacción
 * CBR: el pivote más útil de la capa), luego las especies declaradas, la
 * comuna y el año del catastro regional que levantó el dato. Sin PII: el
 * nombre del productor que CIREN vende como atributo en el producto
 * empaquetado NO está en esta capa.
 *
 * El año se rotula "Levantamiento CIREN <año> · Región de X" con una nota al
 * pie de la fila, porque el rótulo anterior ("Catastro CIREN: Año 2024") se
 * leía como año de plantación del huerto. No lo es: CIREN no publica ningún
 * atributo temporal por predio — el año sale del nombre del sublayer regional
 * y es idéntico para toda la región (ver src/lib/catastro-fruticola.ts).
 */
export function buildCatastroFruticolaPopup(props: CatastroFruticolaProps): string {
  const especies = speciesList(props);
  const principal = (props.especie_01 ?? '').trim() || 'Productor frutícola';
  const color = especieColor(props.especie_01);

  const region = regionLabel(props.regidere);

  const rows: [string, string][] = [];
  if (props.desccomu) rows.push(['Comuna', esc(props.desccomu)]);
  if (especies) rows.push(['Especies declaradas', esc(especies)]);
  if (props.vintage != null) {
    rows.push([
      VINTAGE_LABEL,
      `<span style="font-weight:600">${props.vintage}</span>` +
        (region ? ` · ${esc(region)}` : ''),
    ]);
  }

  // La nota del año va en una fila propia a ancho completo (colspan): dentro de
  // la columna de valores quedaría en una tira de ~90 px y se leería peor que
  // la ambigüedad que viene a resolver.
  const vintageNote =
    props.vintage != null
      ? `<tr><td colspan="2" style="padding-top:.3rem;font-size:0.66rem;line-height:1.35;opacity:.6">` +
        `${esc(VINTAGE_HINT)}</td></tr>`
      : '';

  const body = popupRows(rows) + vintageNote;

  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:210px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(props.rolpredi || principal)}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#fff;background:${color}">` +
    `${esc(principal)}</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">${CATASTRO_FRUTICOLA_ATTRIBUTION}</div>` +
    `</div>`
  );
}

export function buildVegetacionalPopup(props: VegetacionalProps, layerName = ''): string {
  const species = speciesPairs(props);
  const rows: [string, string][] = [];
  if (props.uso) rows.push(['Uso de la tierra', esc(props.uso)]);
  if (props.subuso) rows.push(['Subuso', esc(props.subuso)]);
  if (props.uso_tierra && props.uso_tierra !== props.subuso) rows.push(['Descripción', esc(props.uso_tierra)]);
  if (props.estructura) rows.push(['Estructura', esc(props.estructura)]);
  if (props.cobertura) rows.push(['Cobertura', esc(props.cobertura)]);
  if (props.altura) rows.push(['Altura', esc(props.altura)]);
  if (props.tipo_fores) rows.push(['Tipología forestal', esc(props.tipo_fores)]);
  if (props.subtipofor) rows.push(['Subtipo forestal', esc(props.subtipofor)]);
  if (species.length) rows.push(['Especies dominantes', esc(species.join(' · '))]);
  const conservationSpecies = [props.esp_c1, props.esp_c2].filter((value): value is string => Boolean(value));
  if (conservationSpecies.length) rows.push(['Especies en conservación', esc(conservationSpecies.join(' · '))]);
  if (props.nom_snaspe) rows.push(['Área silvestre protegida', esc(props.nom_snaspe)]);
  if (props.tipo_snasp) rows.push(['Categoría de protección', esc(props.tipo_snasp)]);
  if (props.nom_reg) rows.push(['Región', esc(props.nom_reg)]);
  if (props.nom_prov) rows.push(['Provincia', esc(props.nom_prov)]);
  if (props.nom_com) rows.push(['Comuna', esc(props.nom_com)]);
  if (props.superf_ha != null) rows.push(['Superficie cartográfica', `${props.superf_ha.toLocaleString('es-CL')} ha`]);
  if (props.tc) rows.push(['Código de cambio CONAF', esc(props.tc)]);
  if (props.tipo_poli) rows.push(['Tipo de polígono CONAF', esc(props.tipo_poli)]);
  const vintage = props.vintage || /CONAF\s+(\d{4}(?:-\d{4})?)/i.exec(layerName)?.[1] || '';
  if (vintage || props.nom_reg) {
    rows.push(['Actualización regional', [esc(vintage), esc(props.nom_reg)].filter(Boolean).join(' · ')]);
  }
  const body = popupRows(rows);
  return `<div style="font-size:0.8rem;line-height:1.45;min-width:230px"><div style="font-weight:600;font-size:.92rem">Recursos vegetacionales</div><table style="border-collapse:collapse">${body}</table><div style="margin-top:.35rem;font-size:.62rem;opacity:.5">${VEGETACIONAL_ATTRIBUTION} · cartografía referencial</div></div>`;
}

const hectareas = (value: number | null): string =>
  value == null ? '' : `${value.toLocaleString('es-CL', { maximumFractionDigits: 2 })} ha`;

/** Enlace externo seguro, o '' si la URL no es http(s). */
function externalLink(url: string | null, label: string): string {
  const href = safeHref(url);
  return href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline">${esc(label)} →</a>`
    : '';
}

/**
 * Popup de la capa Humedales (MMA). Un mismo punto puede caer en un humedal
 * urbano declarado y en uno o más polígonos del inventario; se muestran todos,
 * la declaración primero (el endpoint ya los ordena). Con `results` vacío el
 * servicio respondió bien pero el punto no está en ningún humedal: se dice
 * así, para no confundirlo con una falla.
 */
export function buildHumedalesPopup(results: HumedalIdentifyResult[]): string {
  const sections = results.slice(0, 3).map((result) => {
    if (result.kind === 'urbano') {
      const p = result.attributes;
      const rows: [string, string][] = [];
      if (p.codigo) rows.push(['Código', esc(p.codigo)]);
      if (p.comuna) rows.push(['Comuna', esc(p.comuna)]);
      if (p.hectareas != null) rows.push(['Superficie', hectareas(p.hectareas)]);
      if (p.proceso) rows.push(['Proceso', esc(p.proceso)]);
      const resolucion = [esc(p.resolucion), externalLink(p.urlResolucion, 'BCN')].filter(Boolean).join(' · ');
      if (resolucion) rows.push(['Resolución', resolucion]);
      const expediente = externalLink(p.urlExpediente, 'Ver expediente');
      if (expediente) rows.push(['Expediente', expediente]);
      return (
        `<div style="font-weight:600;font-size:.92rem">${esc(p.nombre || 'Humedal urbano')}</div>` +
        `<div style="display:inline-block;margin:.2rem 0 .35rem;padding:1px 7px;border-radius:9px;` +
        `font-size:0.68rem;font-weight:600;color:#14532d;background:${HUMEDALES_URBANOS_COLOR}">` +
        `Humedal urbano declarado · Ley 21.202</div>` +
        `<table style="border-collapse:collapse">${popupRows(rows)}</table>`
      );
    }
    const p = result.attributes;
    const rows: [string, string][] = [];
    const tipo = [p.orden2, p.orden3].filter(Boolean).map((v) => esc(v)).join(' · ');
    if (tipo) rows.push(['Tipo', tipo]);
    const regimen = [...new Set([p.orden4, p.orden5].filter(Boolean))].map((v) => esc(v)).join(' · ');
    if (regimen) rows.push(['Régimen', regimen]);
    if (p.hectareas != null) rows.push(['Superficie', hectareas(p.hectareas)]);
    if (p.hectareasUrbanas) rows.push(['Dentro de límite urbano', hectareas(p.hectareasUrbanas)]);
    if (p.codigo) rows.push(['Código inventario', esc(p.codigo)]);
    const ficha = externalLink(p.urlFicha, 'Ficha SIMBIO');
    if (ficha) rows.push(['Ficha', ficha]);
    const nombre = p.nombre || p.nombreMaster || 'Humedal sin nombre';
    const clase = p.orden1 ? p.orden1.charAt(0) + p.orden1.slice(1).toLocaleLowerCase('es-CL') : 'Inventario';
    return (
      `<div style="font-weight:600;font-size:.92rem">${esc(nombre)}</div>` +
      `<div style="display:inline-block;margin:.2rem 0 .35rem;padding:1px 7px;border-radius:9px;` +
      `font-size:0.68rem;font-weight:600;color:#0f172a;background:${humedalClassColor(p.orden1)};` +
      `border:1px solid rgba(0,0,0,.15)">Inventario Nacional · ${esc(clase)}</div>` +
      `<table style="border-collapse:collapse">${popupRows(rows)}</table>`
    );
  });
  const body = sections.length
    ? sections.join('<hr style="margin:.45rem 0;border:0;border-top:1px solid rgba(0,0,0,.12)"/>')
    : `<div style="font-weight:600;font-size:.92rem">Sin humedal inventariado en este punto</div>` +
      `<div style="opacity:.7;margin-top:.2rem">El servicio del MMA respondió correctamente; el punto no cae en ningún polígono del inventario ni en un humedal urbano declarado.</div>`;
  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:230px;max-width:320px">${body}` +
    `<div style="margin-top:.4rem;font-size:.62rem;opacity:.55">${esc(HUMEDALES_DISCLAIMER)}<br/>${esc(HUMEDALES_ATTRIBUTION)}</div></div>`
  );
}

function normaIpt(z: IptPoligono): [string, string][] {
  const n = z.norma;
  if (!n) {
    return z.tipo !== 'zonificacion' ? [] : [[
      'Subdivisión mínima',
      z.sdpmFuente ? `${esc(z.sdpmFuente)} (según MINVU)` : 'Norma no cargada: ver ordenanza local',
    ]];
  }
  const rows: [string, string][] = [['Subdivisión mínima', `<strong>${n.sdpmM2.toLocaleString('es-CL')} m²</strong>`]];
  const campos: [string, string | null][] = [
    ['Altura máxima', n.alturaMax],
    ['Agrupamiento', n.agrupamiento],
    ['Ocupación de suelo', n.cos],
    ['Constructibilidad', n.constructibilidad],
    ['Densidad máxima', n.densidadMax],
  ];
  for (const [label, valor] of campos) if (valor) rows.push([label, esc(valor)]);
  const fuente = [externalLink(n.url, 'Ordenanza'), esc(`pág. ${n.pagina}, revisado ${n.verificado}`)];
  rows.push(['Norma', fuente.filter(Boolean).join(' · ')]);
  return rows;
}

/** Zonas del plan regulador que contienen el punto (sección de la consulta). */
export function buildIptPopup(result: IptPuntoResult): string {
  const bloques = result.zonas.slice(0, 6).map((z) => {
    const rows: [string, string][] = [];
    const lugar = [z.comuna, z.localidad !== z.comuna ? z.localidad : null].filter(Boolean).join(' · ');
    if (lugar) rows.push(['Comuna', esc(lugar)]);
    if (z.usosPermitidos) rows.push(['Usos permitidos', esc(z.usosPermitidos)]);
    if (z.usosProhibidos) rows.push(['Usos prohibidos', esc(z.usosProhibidos)]);
    rows.push(...normaIpt(z));
    if (z.publicacionDo) rows.push(['Diario Oficial', esc(z.publicacionDo)]);
    const titulo = z.nombre && z.zona && z.nombre.startsWith(z.zona) ? z.nombre : [z.zona, z.nombre].filter(Boolean).join(' · ');
    const clase = z.tipo === 'riesgo' ? 'Área de riesgo · ' : z.tipo === 'proteccion' ? 'Área de protección · ' : '';
    return (
      `<div style="font-weight:600;font-size:.92rem">${esc(titulo || 'Zona sin código')}</div>` +
      `<div style="opacity:.7">${esc(clase + z.instrumento)}</div>` +
      `<table style="border-collapse:collapse">${popupRows(rows)}</table>`
    );
  });
  const parcial = result.incompleto
    ? '<div style="margin-top:.35rem;color:#b91c1c">Un servicio del MINVU no respondió: la lista puede estar incompleta.</div>'
    : '';
  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:230px;max-width:320px">` +
    bloques.join('<hr style="margin:.45rem 0;border:0;border-top:1px solid rgba(0,0,0,.12)"/>') +
    parcial +
    `<div style="margin-top:.4rem;font-size:.62rem;opacity:.55">${esc(IPT_DISCLAIMER)}<br/>${esc(IPT_ATTRIBUTION)}</div></div>`
  );
}

/** Clase de capacidad de uso CIREN de un punto (sección de la consulta). */
export function buildSuelosResult(clase: string, region: string): string {
  return (
    `<div style="font-weight:600;font-size:0.92rem">Capacidad de uso: Clase ${esc(clase)}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .3rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:#1e293b;background:${suelosClassColor(clase)};` +
    `border:1px solid rgba(0,0,0,.15)">Suelos agrológicos CIREN</div>` +
    (region ? `<div style="opacity:.7">${esc(region)}</div>` : '') +
    `<div style="margin-top:.25rem;font-size:0.62rem;opacity:.5">${esc(SUELOS_ATTRIBUTION)}</div>`
  );
}

/** Relieve de un punto a 30 m (sección de la consulta). */
export function buildRelieveResult(r: RelievePunto): string {
  const clase = clasePendiente(r.pendientePct);
  const rows: [string, string][] = [
    ['Cota', esc(formatoCota(r.cota))],
    ['Pendiente', esc(formatoPendiente(r.pendientePct, r.pendienteGrados))],
    ['Exposición', esc(formatoExposicion(r.exposicion, r.pendientePct))],
  ];
  return (
    `<div style="display:inline-block;margin:0 0 .3rem;padding:1px 7px;border-radius:9px;font-size:.68rem;` +
    `font-weight:600;color:${r.pendientePct >= 30 ? '#fff' : '#1e293b'};background:${clase.color};` +
    `border:1px solid rgba(0,0,0,.15)">Clase ${esc(clase.clase)} · ${esc(clase.nombre)} (SAG)</div>` +
    `<table style="border-collapse:collapse">${popupRows(rows)}</table>` +
    (r.pendientePct >= 45
      ? '<div style="margin-top:.3rem">≥ 45 %: umbral del bosque nativo de conservación y protección (Ley 20.283, art. 2 N° 5).</div>'
      : '') +
    `<div style="margin-top:.3rem;font-size:.62rem;opacity:.55">Copernicus GLO-30, celda de 30 m. Modelo de superficie: ` +
    `en bosque o ciudad mide el dosel o el techo, no el suelo.</div>`
  );
}

/** Propiedad rural CIREN de un punto (sección de la consulta). */
export function buildPropiedadRuralResult(p: {
  rol?: string | null;
  comuna?: string | null;
  codRegion?: string | null;
  quality?: string;
}): string {
  const rows: [string, string][] = [];
  if (p.rol) rows.push(['ROL SII del predio', esc(p.rol)]);
  if (p.comuna) rows.push(['Comuna', esc(p.comuna)]);
  if (p.codRegion) rows.push(['Código de región', esc(p.codRegion)]);
  return (
    `<div style="font-weight:600;font-size:.92rem;color:${PROPIEDADES_RURALES_COLOR}">Propiedad rural CIREN</div>` +
    `<table style="border-collapse:collapse;margin-top:.2rem">${popupRows(rows)}</table>` +
    (p.quality === 'rol-invalid' ? '<div style="margin-top:.3rem;color:#b91c1c">ROL no válido en la fuente.</div>' : '') +
    `<div style="margin-top:.3rem;font-size:.62rem;opacity:.55">${esc(PROPIEDADES_RURALES_DISCLAIMER)}<br/>${esc(PROPIEDADES_RURALES_ATTRIBUTION)}</div>`
  );
}

/**
 * Popup de la consulta integrada del punto: coordenadas arriba (decimal y
 * UTM, como las cita una escritura) y una sección por capa activa. Las
 * secciones `listo` traen HTML ya escapado de otro constructor; las demás son
 * una línea de estado. `vacio` no es una falla: el servicio respondió y el
 * punto no tiene dato en esa capa.
 */
export function buildConsultaPuntoPopup(
  coords: { latitud: string; longitud: string; utm: string },
  secciones: ConsultaSeccion[],
): string {
  const label = (titulo: string) =>
    `<div style="font-size:.62rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;opacity:.5;margin-bottom:.15rem">${esc(titulo)}</div>`;
  const body = secciones.map((s) => {
    let content: string;
    switch (s.estado) {
      case 'cargando':
        content = `<div style="opacity:.6">Consultando…</div>`;
        break;
      case 'listo':
        content = s.html;
        break;
      case 'vacio':
        content = `<div style="opacity:.7">${esc(s.mensaje)}</div>`;
        break;
      case 'error':
        content = `<div style="color:#b91c1c">${esc(s.mensaje)}</div>`;
        break;
    }
    return (
      `<section style="border-top:1px solid rgba(127,127,127,.25);padding-top:.4rem;margin-top:.4rem">` +
      `${label(s.titulo)}${content}</section>`
    );
  });
  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:240px">` +
    `<div style="font-weight:600;font-size:.92rem">¿Qué hay aquí?</div>` +
    `<div style="font-family:var(--font-geist-mono),ui-monospace,monospace;font-size:.7rem;opacity:.7;margin-top:.1rem">` +
    `${esc(coords.latitud)}, ${esc(coords.longitud)}<br/>${esc(coords.utm)}</div>` +
    body.join('') +
    `</div>`
  );
}

/** Popup de falla de un servicio remoto: nombra el servicio y la operación. */
export function buildRemoteFailurePopup(title: string, service: string, operation: string): string {
  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:220px">` +
    `<div style="font-weight:600;font-size:0.92rem;color:#b91c1c">${esc(title)}</div>` +
    `<div style="margin-top:.25rem;opacity:.75">El servicio no respondió: ${esc(service)} ` +
    `(operación ${esc(operation)}). Intenta nuevamente en unos segundos.</div></div>`
  );
}

/**
 * Color de texto legible sobre un fondo `#rrggbb`: negro o blanco, el que
 * tenga mayor contraste WCAG. El color de una capa KML lo elige el usuario (o
 * viene del archivo), así que puede ser claro (amarillo, cian) y el blanco
 * fijo quedaba ilegible.
 */
export function badgeTextColor(hex: string): '#111111' | '#ffffff' {
  if (!isHexColor(hex)) return '#ffffff';
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // Contraste con negro (#111 ≈ L 0.0056) vs con blanco (L 1).
  return (l + 0.05) / (0.0056 + 0.05) > 1.05 / (l + 0.05) ? '#111111' : '#ffffff';
}

/**
 * Popup de un feature dentro de una capa KML del usuario. Muestra el nombre
 * del Placemark y su descripción como texto plano: cualquier HTML embebido en
 * el KML (habitual en exportes de Google Earth) se descarta antes de escapar,
 * para no inyectar markup ajeno en la página. `color` es el de la entidad
 * (en modo por entidad difiere del de la capa); solo entra si es `#rrggbb`.
 */
export function buildKmlPopup(
  props: KmlFeatureProps,
  layer: KmlLayer,
  color: string = layer.color,
): string {
  const badge = isHexColor(color) ? color : '#555555';
  const badgeText = badgeTextColor(badge);
  const stripTags = (s: string): string => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const name = kmlPropText(props.name).trim();
  const description = stripTags(kmlPropText(props.description));

  // Usamos el alias editable del perito en el badge de la capa para
  // que el reconocimento visual del feature sea consistente con el panel
  // lateral y con el cajetín del export PNG.
  const layerLabel = kmlDisplayName(layer);
  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:180px;max-width:260px">` +
    `<div style="font-weight:600;font-size:0.92rem">${esc(name || layerLabel)}</div>` +
    `<div style="display:inline-block;margin:.2rem 0 .45rem;padding:1px 7px;border-radius:9px;` +
    `font-size:0.68rem;font-weight:600;color:${badgeText};background:${badge}">Capa KML · ${esc(layerLabel)}</div>` +
    (description ? `<div style="opacity:.75">${esc(description)}</div>` : '') +
    `<div style="margin-top:.35rem;font-size:0.62rem;opacity:.5">Archivo local del usuario · no publicado</div>` +
    `</div>`
  );
}

/**
 * Popup de una celda del mapa de calor de valor. Muestra la mediana como cifra
 * principal, el rango intercuartil como medida de dispersión y el `n` como
 * medida de confianza — el mismo criterio de jerarquía visual del panel de
 * estadísticas (`docs/estadisticas.md` §4): el estadístico robusto al frente.
 *
 * Es el dato de la CELDA más cercana al clic, no el valor interpolado del
 * píxel: lo que se cita en un informe tiene que ser una mediana real de
 * transacciones reales, no el resultado del suavizado.
 */
export function buildHexbinPopup(props: HexbinProps, meta: HexbinMeta): string {
  const unidad = meta.unidad ?? 'clp';
  const porM2 = unidadM2Label(unidad);
  const money = (v: number | null): string => fmtValorM2(v, unidad);
  const rows: [string, string][] = [
    ['Rango intercuartil', `${money(props.p25)} – ${money(props.p75)} /m²`],
    ['Transacciones', `${props.n.toLocaleString('es-CL')} en la celda`],
    ['Mediana del monto', money(props.mediana_monto)],
    ['Resolución', `hexágono de ${hexEdgeLabel(meta.edge_m)} de arista`],
    ['Destino SII', esc(destinoLabel(meta.destino))],
  ];
  const body = popupRows(rows);
  return (
    `<div style="font-size:0.8rem;line-height:1.45;min-width:230px">` +
    `<div style="font-weight:600;font-size:.92rem">${porM2} típico de la celda</div>` +
    `<div style="font-size:1.15rem;font-weight:700;margin:.15rem 0 .35rem">${money(props.mediana_ppm2)}</div>` +
    `<table style="border-collapse:collapse">${body}</table>` +
    `<div style="margin-top:.35rem;font-size:.62rem;opacity:.5">` +
    `Mediana de ${porM2} de terreno. Señal de mercado, no tasación.</div>` +
    `</div>`
  );
}
