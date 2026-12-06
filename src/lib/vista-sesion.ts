/**
 * Última vista del mapa en esta pestaña (centro, zoom, capas y filtros), como
 * la query del permalink (`?…`, o `''` para la vista por defecto).
 *
 * «Volver al mapa» desde `/terminos`, `/privacidad` o `/estado` enlaza a `/`
 * sin query; con esto el mapa vuelve exactamente a donde estaba. Va en un
 * módulo (navegación de cliente) y en `sessionStorage` (si se recargó la otra
 * página): es texto corto, nunca datos. Un permalink en la URL siempre gana.
 */

const CLAVE = 'sig:vista';
let enMemoria: string | null = null;

export function recordarVista(query: string): void {
  enMemoria = query;
  try {
    sessionStorage.setItem(CLAVE, query);
  } catch {
    // Sin sessionStorage (modo privado estricto): queda solo en memoria.
  }
}

/** Query recordada (`?…` o `''`); `''` si no hay. */
export function vistaRecordada(): string {
  if (enMemoria != null) return enMemoria;
  try {
    const guardada = sessionStorage.getItem(CLAVE) ?? '';
    return guardada.startsWith('?') ? guardada : '';
  } catch {
    return '';
  }
}

/** Solo para tests. */
export function olvidarVistaParaTests(): void {
  enMemoria = null;
}
