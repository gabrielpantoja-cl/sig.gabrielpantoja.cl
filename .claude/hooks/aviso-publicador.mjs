#!/usr/bin/env node
// PostToolUse (Edit|Write): al tocar los archivos que el host publicador ejecuta
// como copia revisada (no desde este repo), recuerda que esa copia también debe
// actualizarse. Aviso no bloqueante. La ubicación de la copia es local del
// mantenedor (AGENTS.local.md) y nunca se escribe en este repo público.
import { leerEntrada, rutaRelativa } from './lib.mjs';

const VIGILADOS = [
  /^db\/exportar-[^/]+\.sql$/,
  /^db\/token-puntos\.sql$/,
  /^scripts\/publicar-puntos\.sh$/,
  /^src\/lib\/types\.ts$/,
  /^src\/app\/api\/(points|export)\/route\.ts$/,
];

const entrada = await leerEntrada();
const relativa = rutaRelativa(entrada);
if (!relativa || !VIGILADOS.some((re) => re.test(relativa))) process.exit(0);

process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'PostToolUse',
    additionalContext:
      `Editaste ${relativa}. Si cambian las columnas de /api/points o /api/export, MapPoint, ` +
      'db/exportar-*.sql, db/token-puntos.sql o scripts/publicar-puntos.sh: mantén la paridad SQL ↔ ' +
      'tipos (hay un test) y avisa al usuario que la copia revisada del host publicador debe ' +
      'actualizarse también (ubicación en AGENTS.local.md, fuera del repo público).',
  },
}));
