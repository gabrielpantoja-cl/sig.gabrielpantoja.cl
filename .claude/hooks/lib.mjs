// Utilidades comunes de los hooks de Claude Code de este repo (sin dependencias).
import path from 'node:path';

/** Lee y parsea el JSON que Claude Code entrega por stdin; `{}` si no hay. */
export async function leerEntrada() {
  let texto = '';
  for await (const trozo of process.stdin) texto += trozo;
  try {
    return texto.trim() ? JSON.parse(texto) : {};
  } catch {
    return {};
  }
}

/** Raíz del proyecto: la que fija Claude Code, o el cwd del evento. */
export function raizProyecto(entrada) {
  return process.env.CLAUDE_PROJECT_DIR || entrada.cwd || process.cwd();
}

/** Ruta del archivo editado relativa a la raíz, con `/`; null si está fuera. */
export function rutaRelativa(entrada) {
  const archivo = entrada.tool_input?.file_path;
  if (typeof archivo !== 'string' || !archivo) return null;
  const raiz = raizProyecto(entrada);
  const relativa = path.relative(raiz, path.resolve(raiz, archivo)).split(path.sep).join('/');
  return relativa.startsWith('..') || path.isAbsolute(relativa) ? null : relativa;
}
