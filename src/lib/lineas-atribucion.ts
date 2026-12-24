const SEPARADOR = ' · ';

/**
 * Reparte las fuentes del PNG en líneas que caben en `ancho`. Corta entre
 * fuentes y, si una sola no cabe, entre palabras: el crédito es obligatorio y
 * nunca se recorta. `medir` devuelve el ancho en píxeles de un texto.
 */
export function lineasAtribucion(
  fuentes: readonly string[],
  medir: (texto: string) => number,
  ancho: number,
): string[] {
  const lineas: string[] = [];
  let actual = '';
  const sumar = (trozo: string, union: string): void => {
    const junto = actual ? actual + union + trozo : trozo;
    if (actual && medir(junto) > ancho) {
      lineas.push(actual);
      actual = trozo;
    } else {
      actual = junto;
    }
  };
  for (const fuente of fuentes) {
    if (medir(fuente) <= ancho) {
      sumar(fuente, SEPARADOR);
      continue;
    }
    fuente.split(' ').forEach((palabra, i) => sumar(palabra, i === 0 ? SEPARADOR : ' '));
  }
  if (actual) lineas.push(actual);
  return lineas;
}
