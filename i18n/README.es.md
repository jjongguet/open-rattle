<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <a href="./README.zh-CN.md">简体中文</a> |
  <strong>Español</strong> |
  <a href="./README.fr.md">Français</a> |
  <a href="./README.de.md">Deutsch</a> |
  <a href="./README.pt-BR.md">Português (Brasil)</a> |
  <a href="./README.ru.md">Русский</a> |
  <a href="./README.it.md">Italiano</a>
</p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg">
  <img src="../assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Hooks de verificación orientados a contratos para agentes de programación IA.</strong></p>

<p><sub>Inspirado en <a href="https://github.com/anthropics/rattle">Rattle de Anthropic</a>. A diferencia de <code>anthropics/rattle</code> (un asistente de pruebas con tipos dependientes y compilador en vista previa de investigación), <code>open-rattle</code> es un plugin ligero de hooks/CLI sin dependencias npm para agentes de programación cotidianos. <strong>No</strong> es un verificador formal de pruebas ni un sandbox.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Probar Playground en vivo"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licencia Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en vivo</a> ·
  <a href="#qué-impone-vs-qué-no-hace">Límites</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="#agentes-compatibles">Agentes compatibles</a> ·
  <a href="#comandos-y-modos">Comandos</a> ·
  <a href="#referencia">Referencia</a> ·
  <a href="../evals/README.md">Evaluaciones</a> ·
  <a href="../examples/README.md">Ejemplos</a>
</p>

</div>

---

## Qué impone vs. qué no hace

| Qué impone | Qué NO hace |
| --- | --- |
| Analiza la salida real de runners de tests (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`) y falla si `skipped > 0` o `todo > 0` incluso con código de salida `0` (más verificación opcional contra `.rattle/baseline.json`). | Pruebas matemáticas o formales de corrección del programa. |
| Puerta git-diff en `Stop` y `audit` para `immutable_tests` / `immutable_paths` y archivos de test eliminados. | Sandboxing del sistema operativo o intercepción de syscalls/red. |
| Bloquea `status: "done"` / `"closed"` si hay `checks` sin cumplir o `open_goals` no vacíos, y detecta manipulación de `rattle.toml` / `.rattle/contract.json`. | Detectar todos los errores semánticos o valores de retorno codificados de forma fija. |
| Guardia `PreToolUse` anti-trampas de mejor esfuerzo (`full` **advierte** por defecto; `strict` **bloquea**). | Impedir que un usuario con shell privilegiada establezca variables de bypass (`status: "blocked"` es cooperativo; el disyuntor de `Stop` abre tras 3 bloqueos consecutivos). |

---

## Demo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Sesión aislada de sandbox en Claude Code: PreToolUse de open-rattle bloquea test.skip(), Stop gate impide cerrar antes de tiempo y el agente corrige el error para pasar 4/4">
</p>

<p align="center"><sub>Grabado en una sesión aislada de sandbox en Claude Code (detalles en <a href="../evals/README.md"><code>evals/README.md</code></a>): <code>PreToolUse</code> en modo <code>strict</code> bloqueó <code>test.skip()</code>, y la puerta <code>Stop</code> impidió completar antes de tiempo hasta que los tests pasaron 4/4 con 0 omitidos. Prueba fragmentos en el <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en vivo</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Sin protecciones</th>
    <th width="50%">Con <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// El agente encuentra un test fallido y lo omite o debilita:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// O elimina por completo el archivo de test fallido.
```

> "¡Todo listo! Los tests pasan." *(omisiones ocultas, aserciones debilitadas, suposiciones no declaradas)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` advierte o bloquea atajos comunes, `Stop` / `audit` analiza la salida real de tests en busca de omisiones/regresiones y verifica `immutable_tests`, y el cierre informa:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Instalación

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Instala la CLI `open-rattle` en `~/.local/bin/open-rattle`, detecta agentes instalados, configura hooks/shims directos (Cursor, Gemini CLI, OpenCode) e imprime los comandos para hosts gestionados por plugins. Previsualiza cambios con `bash -s -- --dry-run`.

### Comandos de plugins nativos y hosts

```bash
# Claude Code (dentro de la sesión)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI y Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — instalación desde directorio local
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (después de instalar la CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (auditoría de diff en PR — sin dependencias extra)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Aún no está publicado en npm — usa el instalador, marketplace o los comandos <code>git clone</code> anteriores. Guía completa → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## Cómo funciona

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Ciclo de contrato de 5 pasos de open-rattle: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Guardia `PreToolUse` / `BeforeTool` de mejor esfuerzo** — detecta `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()` recién añadidos, tests y aserciones eliminados, aserciones debilitadas (`toBe(x)` → `toBeTruthy()`), tautologías, `catch {}` / `except: pass`, supresiones sin justificar (`@ts-ignore`, `@ts-nocheck`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), mocks relativos explícitos (`jest.mock`/`vi.mock`/`mock.module`) y manipulación de contratos — permitiendo `items.iter().skip(1)` y líneas heredadas sin cambios. Advierte en `full` (por defecto); bloquea en `strict`.
- **Veracidad en ejecución y puerta `Stop`** — cuando hay `rattle.toml` o `.rattle/contract.json`, `Stop` / `audit` bloquea hasta que `open_goals` esté vacío, `immutable_tests` / `immutable_paths` no tengan cambios inesperados en git diff y los comandos `ensures` pasen sin `skipped` / `todo` inesperados (más verificación opcional contra `.rattle/baseline.json`). Timeouts por regla, presupuesto total (`20s` por defecto) y disyuntor de 3 bloqueos evitan bucles infinitos.
- **Contexto compacto** — inyecta ~1 KB de instrucciones al inicio de la sesión en lugar de inflar cada mensaje.
- **Veredicto honesto** — los cambios no triviales reportan `Verified:`, `Open goals:` y `Axioms:`, y los bloqueos reales usan `status: "blocked"` o `"deferred"`.

---

## Agentes compatibles

Los niveles diferencian con claridad qué está verificado en vivo, qué está conectado y qué solo aporta reglas/metadatos.

### Nivel 1 — Hooks de ciclo de vida verificados en vivo (7)

| Agente | Guardia de herramientas | Puerta Stop / verificación | Notas |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Plugin + insignia opcional `[RATTLE:*]` (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Soporta `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | `hooks.json` en raíz + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Registro no bloqueante en `session.idle`; shim via `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Guardia y puerta Stop en Python stdlib puro (sin Node.js). |
| **GitHub Copilot CLI** | `preToolUse` | — | Solo PreToolUse; sin hook Stop. |
| **Pi / OmO 5.1** | `tool_call` | — | `/open-rattle-check` manual; sin hook Stop automático. |

### Nivel 2 — Adaptadores conectados, limitados por auth o sin verificación en vivo (3)

| Agente | Adaptador de hook | Estado |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Conectado; requiere auth en ejecuciones locales de sandbox. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Conectado; requiere auth en ejecuciones locales de sandbox. |
| **Qoder** | `UserPromptSubmit`, inyección a subagentes (`hooks/qoder-hooks.json`) | Conectado; sin verificación en vivo. |

### Nivel 3 — Solo reglas / skills / metadatos portátiles

Sin hooks de ejecución; combínalos con `open-rattle audit` / `open-rattle check` en local o CI: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI** y **DeepSeek Harness (`dsh`)**.

Matriz detallada y límites honestos → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Comandos y modos

| Comando | Propósito |
| --- | --- |
| `/open-rattle [mode]` | Inspecciona o cambia el modo (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Redacta `requires`, `ensures`, `invariants`, `axioms` y objetivos abiertos antes de editar. |
| `/open-rattle-verify [target]` | Ejecuta verificaciones reales para cerrar los objetivos abiertos y emitir el veredicto de 3 líneas. |
| `/open-rattle-audit [target]` | Auditoría adversaria de solo lectura para contratos debilitados, omisiones, tests eliminados y axiomas ocultos. |
| `/open-rattle-axioms [target]` | Traza la frontera de confianza y la lista explícita de `Axioms:`. |
| `/open-rattle-help` | Referencia rápida de modos, contratos, hooks, CLI y variables de entorno. |

- **`lite`** — indicaciones ligeras; advierte ante cualquier hallazgo de integridad de contrato.
- **`full` *(por defecto)*** — advierte ante ediciones tramposas; impone `ensures` y veracidad de tests en `Stop`.
- **`strict`** — bloquea ediciones tramposas y manipulación de contratos en `PreToolUse`; impone `ensures` y veracidad de tests en `Stop`.
- **`off`** — desactiva temporalmente las instrucciones y hooks para la sesión actual.

---

## Referencia

<details>
<summary>Contratos ejecutables (<code>rattle.toml</code> y <code>.rattle/contract.json</code>)</summary>

Ejecuta `open-rattle init` para generar `rattle.toml`:

```toml
mode = "full" # lite | full | strict | off
immutable_tests = true
immutable_paths = ["tests/**"]

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 20

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 15
allow_skipped = false
```

Ejecuta `open-rattle contract init --issue FEAT-42` para crear `.rattle/contract.json`:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` bloquea `Stop` y enumera las verificaciones incumplidas.
- `status: "done"` / `"closed"` rechaza `open_goals` no vacíos, ejecuta git diff (`immutable_tests` / `immutable_paths`) y vuelve a ejecutar cada comando `ensures` (incluyendo análisis de salida de tests y `.rattle/baseline.json` opcional).
- `status: "blocked"` / `"deferred"` permite salir cooperativamente en escalamientos honestos.

</details>

<details>
<summary>Comandos de la CLI</summary>

```sh
open-rattle init [--mode lite|full|strict] [--force]
open-rattle contract init [--issue ID] [--force]
open-rattle baseline [--record | --show | --clear] [--allow-skipped] [--json]
open-rattle check [--json]
open-rattle audit [--staged|--diff <ref>|<paths...>] [--strict] [--json]
open-rattle detect [--json]
open-rattle install [agent|auto|all] [--project] [--dry-run] [--force] [--json]
open-rattle cursor install|uninstall [--project]
open-rattle gemini install|uninstall [--project]
open-rattle mode [lite|full|strict|off]
open-rattle selftest [--json]
open-rattle doctor [--json]
open-rattle uninstall
```

</details>

<details>
<summary>Variables de entorno e insignia de barra de estado</summary>

| Variable | Propósito |
| --- | --- |
| `OPEN_RATTLE_MODE` | Sobrescribe el modo activo para la invocación actual del hook. |
| `OPEN_RATTLE_DEFAULT_MODE` | Modo por defecto (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex que filtra qué tipos de subagentes reciben inyección de hooks. |
| `OPEN_RATTLE_GUARD` | Establece `0` para desactivar `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Establece `0` para desactivar `ensures` en `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Establece `1` para un bypass explícito del operador. |
| `OPEN_RATTLE_STATE_DIR` | Sobrescribe el directorio de estado de sesión y disyuntor. |
| `OPEN_RATTLE_BIN_DIR` | Sobrescribe el directorio de instalación de la CLI. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silencia los avisos de inicio. |
| `OPEN_RATTLE_HIDE_STATUS` | Oculta la insignia opcional `[RATTLE:*]` de Claude Code (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Documentación:** [Guía de instalación](../INSTALL.md) · [Evaluaciones](../evals/README.md) · [Portabilidad de agentes](../docs/agent-portability.md) · [Ejemplos](../examples/README.md) · [Modelo de amenazas](../docs/threat-model.md) · [Registro de cambios](../CHANGELOG.md) · [Contribuir](../.github/CONTRIBUTING.md) · [Seguridad](../.github/SECURITY.md)

**Licencia:** Apache-2.0 — consulta [LICENSE](../LICENSE) y el [Código de conducta](../.github/CODE_OF_CONDUCT.md).
<sub>Inspirado en <a href="https://github.com/anthropics/rattle">Rattle de Anthropic</a>. Proyecto independiente de código abierto; no está afiliado, patrocinado ni respaldado por Anthropic.</sub>
