/**
 * Expresión mapshaper que deja el campo `ha` del RNAP en hectáreas.
 *
 * El origen lo trae en km² en 574 de los 583 registros y en hectáreas en 9
 * (medido 2026-12-24). Contra la geometría SIN simplificar la razón da ~100 o
 * ~1, sin casos intermedios: 10 los separa. Aplicarla siempre ANTES de
 * `-simplify`, que encoge las áreas chicas.
 */
export const HA_A_HECTAREAS =
  'ha = ha > 0 && this.area / 1e4 / ha > 10 ? Math.round(ha * 1e6) / 1e4 : ha';
