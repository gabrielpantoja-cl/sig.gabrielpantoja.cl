/**
 * Fórmula canónica del origen de las transacciones. Es la ÚNICA forma de
 * citarlo: interfaz, leyendas, exportaciones (PNG, PDF, GeoJSON), /api/dataset
 * y textos legales la importan de aquí. Los textos estáticos que no pueden
 * importarla (README, CITATION.cff, OpenAPI, docs) la copian literal.
 *
 * Dice QUÉ fuentes se usan; el CÓMO (obtención, cruce y georreferenciación) es
 * metodología propia y no se describe en este repositorio.
 */
export const FUENTE_TRANSACCIONES =
  'Elaboración propia a partir de registros públicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raíces (CBR)';

/** Complemento de la fórmula, para /privacidad y /terminos. */
export const METODO_TRANSACCIONES =
  'Los datos se cruzan, depuran y georreferencian con una metodología propia.';

/**
 * La fórmula sin tildes, para cabeceras HTTP (`X-Attribution`): un valor de
 * cabecera solo admite bytes, y fuera de ASCII cada cliente lo decodifica a su
 * manera. Se deriva de la fórmula, nunca se escribe aparte.
 */
export const FUENTE_TRANSACCIONES_ASCII = FUENTE_TRANSACCIONES.normalize('NFD').replace(
  /[\u0300-\u036f]/g,
  '',
);

/** Cabecera `Link` hacia las condiciones de uso (RFC 8288, relación `terms-of-service`). */
export const LINK_TERMINOS = '</terminos>; rel="terms-of-service"';
