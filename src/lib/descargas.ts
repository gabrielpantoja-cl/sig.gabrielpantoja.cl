/**
 * Interruptor de la descarga de compraventas (CSV y GeoJSON).
 *
 * En pausa desde el 2026-12-24, mientras se define cómo anonimizar el archivo:
 * cada fila lleva ROL, fecha, comuna, monto y coordenadas, y juntos permiten
 * llegar a una persona a través del Conservador. Con `true`, los filtros no
 * muestran los botones y `/api/export` responde 503. El mapa, los filtros y las
 * estadísticas no cambian. Para reabrirla basta con `false`.
 */
export const DESCARGAS_PAUSADAS: boolean = true;
