# `.claude/` — config agéntica del repo (Claude Code primero, OpenCode compatible)

Esta carpeta es la **fuente canónica** de todo lo que los agentes leen. Claude
Code es la herramienta principal; OpenCode reutiliza lo que puede leer (skills,
comandos, reglas) y tiene sus propios agentes. Edita aquí; nunca dupliques un
archivo en `.opencode/`.

| Ruta | Claude Code | OpenCode | Cómo |
|---|---|---|---|
| `rules/*.md` | ✅ bajo demanda (`paths:`) | ✅ siempre | OpenCode vía `instructions` en `../opencode.json` |
| `skills/<name>/SKILL.md` | ✅ | ✅ | Ambos leen `.claude/skills/` de forma nativa |
| `commands/*.md` | ✅ `/name` | ✅ `/name` | OpenCode vía la junction `.opencode/commands` |
| `agents/*.md` | ✅ subagentes | — | Formato Claude (`tools:`, `skills:`) |
| `hooks/*.mjs` + `settings.json` › `hooks` | ✅ | — | Node sin dependencias |
| `settings.json` (permisos) | ✅ | ✅ | Espejados a mano en `../opencode.json` |
| `settings.local.json` | ✅ | — | Personal, gitignorado |
| `../.opencode/agents/*.md` | — | ✅ | Formato OpenCode (`permission:`) |
| `../.githooks/pre-push` | ✅ | ✅ | Hook de git: también protege los push humanos |
| `../.mcp.json` | ✅ | — | Solo shadcn (ver abajo) |

## Setup (una vez por clon)

```sh
npm run agents:link
```

Crea `.opencode/commands → .claude/commands` (junction en Windows, sin admin;
symlink en el resto) y fija `core.hooksPath=.githooks`, que activa el `pre-push`
(lint → typecheck → test, los pasos de CI salvo `build`). Es idempotente. El hook
de Claude `session-check` avisa al abrir sesión si falta alguna de las dos cosas.

## Qué va dónde

| Necesidad | Mecanismo | Por qué |
|---|---|---|
| Hechos que valen en toda sesión (comandos, arquitectura, HARD RULES) | `../AGENTS.md` (importado por `../CLAUDE.md`) | Se carga siempre: mantenerlo < 200 líneas |
| Invariantes de un área | `rules/<área>.md` con `paths:` | Claude las carga solo al tocar un archivo que coincide |
| Conocimiento o checklist largo de un dominio | `skills/` | Solo la descripción ocupa contexto hasta que se usa |
| Flujo que el usuario lanza (`/release`, `/nueva-capa`) | `skills/` (con `disable-model-invocation: true` si solo debe lanzarlo el usuario) | Las skills reemplazan a los comandos en Claude Code |
| Revisión con contexto aislado | `agents/` | Solo vuelve el informe final al hilo principal |
| Algo que debe pasar siempre, sin depender del modelo | hook (Claude) o `pre-push` (git) | Determinista |

### Reglas (`rules/`)

| Archivo | Se carga al tocar |
|---|---|
| `capas.md` | `MapView`, `src/components/map/**`, hooks, libs de capas, `scripts/build-*.mjs`, `public/data/**` |
| `api.md` | `src/app/api/**`, `src/proxy.ts`, `neon`/`security`/`filters`/`types`/`dataset`…, OpenAPI |
| `puntos.md` | `db/**`, `scripts/publicar-puntos.sh`, `points-snapshot`, `types.ts`, rutas points/export |

Solo `paths:` se lee del frontmatter. Una regla no reemplaza a su skill: la regla
es la lista corta de «no romper»; la skill, el procedimiento completo.

### Skills

| Skill | Cubre | Invocación |
|---|---|---|
| `api-pii-review` | PII (Ley 19.628), SQL, `enforce()`, claves de caché, analytics | auto (`paths:`) |
| `leaflet-canvas-sync` | React ↔ Leaflet, limpieza, `reorderOverlays`, presupuestos | auto (`paths:`) |
| `map-export` | Captura PNG, CORS/taint, cajetín, atribuciones | auto (`paths:`) |
| `spatial-data-parsing` | KML/GeoJSON, topes, ETL de fuentes oficiales | auto (`paths:`) |
| `nueva-capa` | Receta de capa nueva como plan de trabajo | `/nueva-capa <capa>` o auto |
| `release` | Bump SemVer coordinado, CHANGELOG, tag (sin push) | solo `/release menor\|parche` |

`paths:`, `allowed-tools`, `argument-hint` y `disable-model-invocation` son
extensiones de Claude Code; OpenCode ignora las claves que no conoce.

### Subagentes (`agents/`, solo Claude Code)

Revisores de **solo lectura** (`disallowedTools: Edit, Write`), en `model: sonnet`
para ahorrar cuota: el hilo principal razona, ellos revisan. Precargan la skill
con `skills:`; nunca repiten sus reglas (se edita la skill, no el agente).

| Agente | Skills | Delegar antes de commitear… |
|---|---|---|
| `revisor-api` | `api-pii-review` | `src/app/api/**`, `db/*.sql`, libs de datos |
| `revisor-gis` | `leaflet-canvas-sync`, `map-export`, `spatial-data-parsing` | mapa, hooks de capas, export, KML |
| `revisor-etl` | `spatial-data-parsing` | `scripts/build-*.mjs`, `public/data/` |

Equivalentes OpenCode: `neon-data-engineer-agent`, `gis-architect-agent` +
`canvas-export-agent`, `etl-pipeline-engineer-agent`. Para una revisión general
del diff, `/code-review` (integrado en Claude Code).

### Hooks de Claude Code (`hooks/`, cableados en `settings.json`)

| Hook | Evento | Qué hace |
|---|---|---|
| `session-check.mjs` | `SessionStart` (startup) | Avisa si falta `npm run agents:link`; silencioso si todo está bien |
| `lint-on-edit.mjs` | `PostToolUse` (`Edit\|Write`) | ESLint sobre el archivo editado de `src/`, `scripts/` o `test/`; si hay errores, exit 2 y Claude los ve al instante |
| `aviso-publicador.mjs` | `PostToolUse` (`Edit\|Write`) | Al tocar SQL de exportación, `MapPoint` o las rutas points/export, recuerda la paridad y la copia del host publicador |

Se ejecutan con `node "${CLAUDE_PROJECT_DIR}/…"`, así que en Windows necesitan
Git Bash (el shell por defecto de Claude Code cuando está instalado). Un hook que
falla por otra razón no bloquea nada. `/hooks` los lista.

El `pre-push` sigue siendo un hook de **git** y no de Claude: es un solo archivo,
corre para cualquier cliente (humano, Claude, OpenCode) y su stderr le llega al
agente como salida del comando fallido.

## Permisos (`settings.json` ↔ `opencode.json`)

Ninguna herramienta lee el archivo de la otra: las reglas viven dos veces y
cambian juntas.

| Claude Code (`settings.json`) | OpenCode (`opencode.json`, V2 `permissions`) |
|---|---|
| `Bash(npm run build *)` en `ask` | `{ "action": "shell", "resource": "npm run build *", "effect": "ask" }` |
| `Read(.env.*)` en `deny` | `{ "action": "read", "resource": "*.env.*", "effect": "deny" }` |
| `Read(!.env.example)` en `deny` (excepción) | una regla `allow` posterior para `*.env.example` |

Precedencia: Claude evalúa deny → ask → allow en todos los ámbitos (un `ask` del
proyecto gana a un `allow` personal); OpenCode aplica la **última** regla que
coincide. En `opencode.json`, reglas amplias primero y excepciones después.

Las reglas de MCP de Neon (`mcp__Neon__*`) solo existen del lado Claude: niegan las
herramientas destructivas y piden permiso antes de `run_sql`.

## MCP: solo shadcn en `.mcp.json`

`../.mcp.json` declara únicamente el MCP de **shadcn** (lee el registro de
componentes; sin credenciales ni acceso a datos). Claude Code lo resuelve en
Windows, macOS y Linux. Todo lo demás se agrega por máquina, nunca al proyecto:

```sh
claude mcp add --scope user playwright -- npx -y @playwright/mcp@latest --headless
claude mcp add --scope user context7 -- npx -y @upstash/context7-mcp
```

En Windows nativo, si un servidor `npx` no arranca, antepone `cmd /c`. **Nunca**
agregues un MCP de base de datos (p. ej. Neon) a nivel de proyecto: corre con
permisos de escritura.

## Escribir un comando que funcione en ambos

Mismo cuerpo (`$ARGUMENTS`, `` !`shell` ``, `@archivo`); cada herramienta ignora
el frontmatter que no conoce:

```markdown
---
description: <obligatorio — se ve en ambos selectores>
agent: build                     # OpenCode
allowed-tools: Bash(npx tsc:*)   # Claude Code: los pasos `!` corren sin preguntar
---
```

No pongas un `README.md` dentro de `commands/`: ambos lo expondrían como `/README`.
Para flujos nuevos prefiere una skill (`skills/<name>/SKILL.md`): admite archivos
de apoyo y `paths:`.

## Escribir una skill

Una carpeta por skill; `name` igual a la carpeta (kebab-case). Pon las palabras
gatillo al principio de `description` (lo único que ven los agentes antes de
cargarla). Cuerpo < 500 líneas; el detalle, en archivos de apoyo o en `docs/`.

```markdown
---
name: <nombre-carpeta>
description: <qué hace Y cuándo usarla>
paths:                       # Claude: se activa al tocar estos archivos
  - "src/lib/<algo>.ts"
license: MIT
compatibility: claude-code, opencode
metadata:
  category: <tool | doctrine | data-sensitivity | workflow>
  data-tier: <A | B | C | D>
---
```

Cita código por **nombre de símbolo** (`drawOverlayPaneToCanvas`,
`reorderOverlays()`), nunca por número de línea: es lo primero que se pudre.

## Repo público

Nada de lo que vive aquí puede contener credenciales, rutas de la máquina del
mantenedor, identificadores de infraestructura ni contenido de peritajes. Lo
personal va en `CLAUDE.local.md` / `AGENTS.local.md` / `settings.local.json`
(gitignorados) o en `~/.claude/`.

Docs: [Claude Code](https://code.claude.com/docs/en/overview) ·
[skills](https://code.claude.com/docs/en/skills) ·
[subagentes](https://code.claude.com/docs/en/sub-agents) ·
[memoria y reglas](https://code.claude.com/docs/en/memory) ·
[hooks](https://code.claude.com/docs/en/hooks) ·
[OpenCode skills](https://opencode.ai/docs/skills/) ·
[OpenCode commands](https://opencode.ai/docs/commands/).
