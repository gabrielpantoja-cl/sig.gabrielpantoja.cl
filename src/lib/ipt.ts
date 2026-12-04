/**
 * Capa «Zonificación IPT»: Instrumentos de Planificación Territorial del
 * MINVU (planes reguladores comunales e intercomunales). Capa dinámica remota:
 * un PNG por vista (`/api/ipt/export`) y consulta por punto (`/api/ipt/punto`)
 * contra `geoide.minvu.cl/server/rest/services/IPT`. Qué servicio y subcapa
 * cubre cada lugar sale de `ipt-indice.json` (`npm run data:build:ipt`).
 *
 * La zona y sus usos vienen del MINVU; las normas urbanísticas (subdivisión
 * predial mínima, altura, coeficientes) NO: salen de las ordenanzas locales
 * transcritas en `ipt-normas/`. Plan y decisiones: `docs/planes/plan-ipt.md`.
 */

export const IPT_AMBITOS = ['comunal', 'intercomunal'] as const;
export type IptAmbito = (typeof IPT_AMBITOS)[number];
export type IptTipo = 'zonificacion' | 'riesgo' | 'proteccion' | 'limite';

export const iptExportUrl = (ambito: IptAmbito): string => `/api/ipt/export?ambito=${ambito}`;
export const IPT_PUNTO_URL = '/api/ipt/punto';

export const IPT_SERVICE_NAME = 'MINVU · IPT · ArcGIS MapServer';
export const IPT_SOURCE_URL = 'https://ide.minvu.cl/';
export const IPT_ATTRIBUTION = 'Fuente: MINVU · Instrumentos de Planificación Territorial';
export const IPT_DISCLAIMER =
  'Interpretación del MINVU de los planos oficiales. No reemplaza el Certificado de Informaciones Previas (CIP) de la DOM ni la ordenanza vigente.';

/** Más lejos no se distinguen las zonas y la vista abarca muchos planes. */
export const IPT_MIN_ZOOM: Record<IptAmbito, number> = { comunal: 12, intercomunal: 9 };
export const IPT_OPACITY = 0.6;
/** Muestra del panel; en el mapa manda la simbología de cada plan del MINVU. */
export const IPT_COLOR: Record<IptAmbito, string> = { comunal: '#c2410c', intercomunal: '#7c3aed' };
export const IPT_LABEL: Record<IptAmbito, string> = {
  comunal: 'Zonificación PRC',
  intercomunal: 'Planes intercomunales (PRI/PRM)',
};

export const esIptAmbito = (value: string): value is IptAmbito =>
  (IPT_AMBITOS as readonly string[]).includes(value);

/** Norma urbanística transcrita de una ordenanza. `null` = no la fija o no se revisó. */
export interface IptNorma {
  sdpmM2: number;
  alturaMax: string | null;
  agrupamiento: string | null;
  cos: string | null;
  constructibilidad: string | null;
  densidadMax: string | null;
  documento: string;
  url: string;
  pagina: number;
  verificado: string;
}

export interface IptPoligono {
  ambito: IptAmbito;
  tipo: IptTipo;
  instrumento: string;
  comuna: string | null;
  localidad: string | null;
  zona: string | null;
  nombre: string | null;
  usosPermitidos: string | null;
  usosProhibidos: string | null;
  publicacionDo: string | null;
  /** Subdivisión mínima tal como la trae el MINVU (solo unas pocas capas). */
  sdpmFuente: string | null;
  norma: IptNorma | null;
}

export interface IptPuntoResult {
  zonas: IptPoligono[];
  /** Algún servicio del MINVU no respondió: la lista puede estar incompleta. */
  incompleto: boolean;
}
