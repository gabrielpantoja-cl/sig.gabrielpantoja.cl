import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Mover un documento rompe enlaces sin que nada avise: cada enlace relativo de
// un .md versionado (o nuevo) debe apuntar a un archivo que exista.
const archivos = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.md'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && existsSync(f));

describe('enlaces de la documentacion', () => {
  it('no hay enlaces relativos a archivos inexistentes', () => {
    const rotos = [];
    for (const archivo of archivos) {
      const texto = readFileSync(archivo, 'utf8').replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
      for (const [, destino] of texto.matchAll(/\]\(([^)\s]+)\)/g)) {
        // Fuera: URLs, anclas y rutas de GitHub (../../issues/...).
        if (/^([a-z]+:|#|\.\.\/\.\.\/(issues|security))/i.test(destino)) continue;
        const ruta = path.join(path.dirname(archivo), decodeURI(destino.split('#')[0]));
        if (!existsSync(ruta)) rotos.push(`${archivo} -> ${destino}`);
      }
    }
    expect(rotos).toEqual([]);
  });
});
