#!/usr/bin/env node
// PostToolUse (Edit|Write): corre ESLint solo sobre el archivo recién editado y,
// si hay errores, se los devuelve a Claude (exit 2 + stderr) para que los corrija
// en el acto, en vez de descubrirlos en el pre-push o en CI. Las advertencias no
// bloquean. Si ESLint no está instalado o falla su configuración, no hace nada.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { leerEntrada, raizProyecto, rutaRelativa } from './lib.mjs';

const entrada = await leerEntrada();
const relativa = rutaRelativa(entrada);
if (!relativa || !/^(src|scripts|test)\/.+\.(ts|tsx|mjs|js)$/.test(relativa)) process.exit(0);

const raiz = raizProyecto(entrada);
const eslint = path.join(raiz, 'node_modules', 'eslint', 'bin', 'eslint.js');
if (!existsSync(eslint) || !existsSync(path.join(raiz, relativa))) process.exit(0);

const r = spawnSync(process.execPath, [eslint, '--no-warn-ignored', relativa], {
  cwd: raiz,
  encoding: 'utf8',
  timeout: 25_000,
});

// 1 = hay errores de lint. 0 = limpio. Otro código (2 = config rota) o timeout: no estorbar.
if (r.status === 1) {
  process.stderr.write(`ESLint encontró errores en ${relativa} (corrígelos antes de seguir):\n${r.stdout.trim()}\n`);
  process.exit(2);
}
process.exit(0);
