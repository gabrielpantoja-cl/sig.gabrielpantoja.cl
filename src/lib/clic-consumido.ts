/**
 * Un clic del mapa que ya atendió una capa (p. ej. un anillo de transacciones
 * que acerca el mapa) y que «¿Qué hay aquí?» no debe volver a atender. La capa
 * lo marca en `preclick`, que Leaflet dispara antes de `click`.
 */
const consumidos = new WeakSet<Event>();

export function marcarClicConsumido(ev: Event): void {
  consumidos.add(ev);
}

export function clicConsumido(ev: Event | undefined): boolean {
  return !!ev && consumidos.has(ev);
}
