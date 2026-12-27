import 'server-only';
import { types } from '@neondatabase/serverless';

/**
 * Cliente de la base de lectura: un servicio HTTPS de solo lectura que recibe
 * `{ text, params }` y responde `{ fields, rows }`. Solo servidor (`LECTURA_URL`,
 * `LECTURA_KEY`; nunca `NEXT_PUBLIC_`).
 *
 * Errores: 400 con `{ code }` trae el SQLSTATE de la consulta y se conserva en
 * `code`, igual que con los drivers de Postgres; 401, 429, 5xx, red y tiempo
 * agotado salen sin `code`, así `neon.ts` los trata como caída. El estado HTTP
 * manda: solo se lee el cuerpo de un 400, los demás pueden traer HTML. Un 504 es
 * una consulta que el servicio cortó por lenta, no un error de la consulta.
 *
 * Cada valor llega como texto o `null` con el OID de su tipo y se convierte con
 * los mismos conversores del driver de Neon, así una ruta recibe lo mismo de
 * cualquiera de las dos bases (bigint y numeric como texto, fechas como `Date`).
 */
export class LecturaError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'LecturaError';
  }
}

export async function consultarLectura(
  { url, key }: { url: string; key: string },
  text: string,
  params: unknown[],
  signal: AbortSignal,
): Promise<unknown[]> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, params }),
    cache: 'no-store',
    // Una redirección podría llevar la clave a otro sitio.
    redirect: 'error',
    signal,
  });
  if (!res.ok) {
    const cuerpo =
      res.status === 400 ? ((await res.json().catch(() => null)) as { code?: unknown } | null) : null;
    const code = typeof cuerpo?.code === 'string' ? cuerpo.code : undefined;
    // Sin el mensaje del servicio: podría citar valores de la consulta.
    throw new LecturaError(`base de lectura: HTTP ${res.status}${code ? ` (${code})` : ''}`, res.status, code);
  }
  const cuerpo = (await res.json()) as { fields?: unknown; rows?: unknown } | null;
  if (!Array.isArray(cuerpo?.fields) || !Array.isArray(cuerpo.rows)) {
    throw new LecturaError('base de lectura: respuesta con otra forma', res.status);
  }
  return aFilas(cuerpo.fields as Campo[], cuerpo.rows as (string | null)[][]);
}

interface Campo {
  name: string;
  dataTypeID: number;
}

function aFilas(campos: Campo[], filas: (string | null)[][]): Record<string, unknown>[] {
  const columnas = campos.map((c) => ({ nombre: c.name, leer: types.getTypeParser(c.dataTypeID) }));
  return filas.map((fila) =>
    Object.fromEntries(
      columnas.map(({ nombre, leer }, i) => [nombre, fila[i] == null ? null : leer(fila[i])]),
    ),
  );
}
