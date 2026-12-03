import { COMUNAS_STYLE } from './comunas';
import { NDVI_VISUAL_OPACITY } from './ndvi-visual';
import { SUELOS_OPACITY } from './suelos';
import { VEGETACIONAL_OPACITY } from './vegetacional';
import { PROPIEDADES_RURALES_OPACITY } from './propiedades-rurales';
import { HUMEDALES_OPACITY } from './humedales';
import { RELIEVE_OPACITY } from './relieve';
import { IPT_OPACITY } from './ipt';
import { SII_PREDIOS_OPACITY } from './sii-predios';

/** Opacidad absoluta; en vectores solo cambia el relleno, no el borde. */
export const DEFAULT_LAYER_OPACITY = {
  comunas: COMUNAS_STYLE.fillOpacity,
  suelos: SUELOS_OPACITY,
  bioclima: 0.6,
  vegetacional: VEGETACIONAL_OPACITY,
  propiedadesRurales: PROPIEDADES_RURALES_OPACITY,
  catastroFruticola: 0.32,
  ndviVisual: NDVI_VISUAL_OPACITY,
  humedales: HUMEDALES_OPACITY,
  zonificacionPrc: IPT_OPACITY,
  zonificacionPri: IPT_OPACITY,
  relieve: RELIEVE_OPACITY,
  siiPredios: SII_PREDIOS_OPACITY,
};

export type LayerOpacity = typeof DEFAULT_LAYER_OPACITY;
