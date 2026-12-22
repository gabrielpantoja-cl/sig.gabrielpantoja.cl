import L from 'leaflet';

/** Alto del pin en px (de la punta al borde superior) y radio de su cabeza. */
export const PIN_ALTO = 26;
const PIN_RADIO = 8;

/** Lo que se usa del renderer canvas de Leaflet 1.9 (API privada, estable). */
interface RendererCanvas {
  _drawing?: boolean;
  _ctx?: CanvasRenderingContext2D;
}
interface Interno {
  _point: L.Point;
  _pxBounds: L.Bounds;
  _renderer: RendererCanvas;
  _clickTolerance(): number;
  _empty(): boolean;
}

/**
 * Pin estilo Google Earth cuya PUNTA está en la coordenada. Es un Path del
 * canvas compartido y no un `L.Marker`: conserva el orden de
 * `reorderOverlays`, el clic y el popup de los demás vectores, y sale en el PNG
 * sin código propio (los marcadores DOM no entran a esa captura).
 */
export class PinCanvas extends L.CircleMarker {
  private get interno(): Interno {
    return this as unknown as Interno;
  }

  /** Área que el canvas borra y redibuja: el pin completo, no un círculo. */
  protected _updateBounds(): void {
    const p = this.interno;
    const w = p._clickTolerance() + 1;
    p._pxBounds = L.bounds(
      p._point.subtract([PIN_RADIO + w, PIN_ALTO + w]),
      p._point.add([PIN_RADIO + w, w]),
    );
  }

  protected _containsPoint(p: L.Point): boolean {
    const { _point: punta } = this.interno;
    const tol = this.interno._clickTolerance();
    const dx = Math.abs(p.x - punta.x);
    const sube = punta.y - p.y;
    const cabeza = Math.hypot(dx, sube - (PIN_ALTO - PIN_RADIO)) <= PIN_RADIO + tol;
    const cuerpo = sube >= -tol && sube <= PIN_ALTO - PIN_RADIO &&
      dx <= (PIN_RADIO * Math.max(0, sube)) / (PIN_ALTO - PIN_RADIO) + tol;
    return cabeza || cuerpo;
  }

  protected _updatePath(): void {
    const { _renderer: r, _point: { x, y } } = this.interno;
    const ctx = r._ctx;
    if (!r._drawing || !ctx || this.interno._empty()) return;
    const cy = y - PIN_ALTO + PIN_RADIO;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 1.5, cy + PIN_RADIO + 2, x - PIN_RADIO * 0.87, cy + PIN_RADIO * 0.5);
    ctx.arc(x, cy, PIN_RADIO, Math.PI * (5 / 6), Math.PI * (1 / 6));
    ctx.quadraticCurveTo(x + 1.5, cy + PIN_RADIO + 2, x, y);
    ctx.closePath();
    // Solo se usa `fillColor`: L.geoJSON reaplica a cada punto el estilo de los
    // polígonos (relleno translúcido, borde del color) y el pin se perdería.
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.options.fillColor ?? '#dc2626';
    ctx.fill();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(17,17,17,0.85)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, cy, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(17,17,17,0.8)';
    ctx.fill();
  }
}
