---
name: release
description: Publica una versión SemVer del SIG — bump coordinado de package.json, src/lib/version.ts, docs/openapi.yaml y CITATION.cff, cierre de «No publicado» en CHANGELOG.md, tests, commit chore(release) y tag anotado. Solo a pedido del usuario (/release menor|parche|mayor).
argument-hint: "menor | parche | mayor"
disable-model-invocation: true
allowed-tools:
  - Bash(git status *)
  - Bash(git describe *)
  - Bash(git log *)
  - Bash(node -p *)
license: MIT
compatibility: claude-code, opencode
metadata:
  category: workflow
  data-tier: D
---

# /release $ARGUMENTS

Publica la siguiente versión. Política completa: `AGENTS.md` § Versioning y el
comentario de cabecera de `src/lib/version.ts`.

## 0. Antes de tocar nada

- Estado actual: !`git status --short`
- Versión actual: !`node -p "require('./package.json').version"`
- Último tag: !`git describe --tags --abbrev=0`
- Commits desde el último tag: !`git log --oneline $(git describe --tags --abbrev=0)..HEAD`

Detente y pregunta si: el árbol no está limpio, no estás en `main`, no hay commits
desde el último tag, o «No publicado» del `CHANGELOG.md` está vacío.

## 1. Elegir el número

- `$ARGUMENTS` dice el tipo. Si falta, propón uno según los commits y pregunta.
- **MAYOR** solo si hay un cambio incompatible de `/api/*`, de la licencia o de la
  atribución de los datos, y ya pasaron 90 días de `Deprecation`/`Sunset`
  (`docs/api-contrato.md` § 5). Si no se cumple, no sigas: explícalo.
- **MENOR**: una capacidad visible nueva (capa, función, export) o una adición
  compatible a la API. **PARCHE**: correcciones, estilo, datos regenerados.

## 2. Cambios (todos juntos, mismo número)

1. `package.json` → `"version"` (y la raíz de `package-lock.json`: `npm version <x.y.z> --no-git-tag-version` hace ambos).
2. `src/lib/version.ts` → `APP_VERSION`.
3. `docs/openapi.yaml` → `info.version` (un test exige que coincida con `version.ts`).
4. `CITATION.cff` → `version` y `date-released` (fecha de hoy, `AAAA-MM-DD`).
5. `CHANGELOG.md`: renombra `## No publicado` a `## [x.y.z] — AAAA-MM-DD`, con una
   línea de resumen debajo, y abre un `## No publicado` vacío encima. Respeta el
   formato Keep a Changelog y el estilo existente (español, viñetas con negrita).

## 3. Verificar

`npm run lint`, `npm run typecheck`, `npm test`. Si algo falla, corrige o detente;
nunca etiquetes con checks rojos. No corras `npm run build` sin permiso.

## 4. Commit y tag

```sh
git add -A
git commit -m "chore(release): vX.Y.Z — <resumen en una línea>"
git tag -a vX.Y.Z -m "vX.Y.Z — <resumen en una línea>"
```

**No hagas push ni deploy.** Termina mostrando el resumen y el comando que el
usuario puede correr: `git push origin main --follow-tags`.
