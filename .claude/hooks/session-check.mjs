#!/usr/bin/env node
// SessionStart: comprueba que este clon tenga la config agéntica enlazada
// (`npm run agents:link`): la junction .opencode/commands y el hook pre-push
// (core.hooksPath=.githooks). Silencioso si todo está bien; si falta algo, lo
// dice como contexto para que Claude se lo proponga al usuario.
import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import { leerEntrada, raizProyecto } from './lib.mjs';

const raiz = raizProyecto(await leerEntrada());
const faltas = [];

if (!lstatSync(path.join(raiz, '.opencode', 'commands'), { throwIfNoEntry: false })) {
  faltas.push('falta el enlace .opencode/commands → .claude/commands');
}

let hooksPath = '';
try {
  hooksPath = execFileSync('git', ['config', '--get', 'core.hooksPath'], { cwd: raiz, encoding: 'utf8' }).trim();
} catch {
  // Sin valor: git sale con 1.
}
if (hooksPath !== '.githooks') {
  faltas.push(`core.hooksPath es «${hooksPath || '(vacío)'}», no «.githooks»: el pre-push (lint, typecheck, test) no corre`);
}

if (faltas.length) {
  process.stdout.write(
    `Config agéntica incompleta en este clon: ${faltas.join('; ')}. ` +
    'Propón al usuario correr `npm run agents:link` (idempotente) antes de commitear.\n',
  );
}
