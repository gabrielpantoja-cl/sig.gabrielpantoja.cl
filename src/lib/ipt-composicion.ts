/**
 * Superpone imágenes RGBA del mismo tamaño sobre `base` (operador «source
 * over»), para una vista que cruza servicios regionales distintos.
 */
export function componerPng(base: Uint8Array, capas: Uint8Array[]): void {
  for (const capa of capas) {
    for (let i = 0; i < base.length; i += 4) {
      const a = capa[i + 3] / 255;
      if (a === 0) continue;
      const b = base[i + 3] / 255;
      const total = a + b * (1 - a);
      for (let k = 0; k < 3; k++) {
        base[i + k] = Math.round((capa[i + k] * a + base[i + k] * b * (1 - a)) / total);
      }
      base[i + 3] = Math.round(total * 255);
    }
  }
}
