import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * GET /openapi.yaml — la especificación vigente del contrato público
 * (`docs/openapi.yaml`, la fuente). Se genera en el build (`force-static`):
 * no lee archivos en tiempo de ejecución ni consulta ninguna base, y cada
 * deploy publica la versión que trae su commit.
 */
export const dynamic = 'force-static';

export function GET() {
  const spec = readFileSync(path.join(process.cwd(), 'docs', 'openapi.yaml'), 'utf8');
  return new Response(spec, {
    headers: {
      'Content-Type': 'application/yaml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
      Link: '</terminos>; rel="terms-of-service"',
    },
  });
}
