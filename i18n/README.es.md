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

<p><strong>Impide que tu agente de programación IA falsifique tests en verde.</strong></p>

<p><sub>Protecciones basadas en contratos y verificación de puerta de parada (Stop-gate) para Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes y más de 25 agentes de programación.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Probar Playground en vivo"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 de 9 CLIs verificadas en vivo, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licencia Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en vivo</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="#demostración-en-vivo">Demo</a> ·
  <a href="#qué-impone">Cómo funciona</a> ·
  <a href="#agentes-compatibles">Agentes compatibles</a> ·
  <a href="#comandos-y-modos">Comandos</a> ·
  <a href="#referencia">Referencia</a> ·
  <a href="../evals/README.md">Evaluaciones y pruebas</a> ·
  <a href="../examples/README.md">Ejemplos</a>
</p>

</div>

---

## Demostración en vivo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Sesión real de sandbox en Claude Code: PreToolUse de open-rattle bloquea test.skip(), la puerta Stop impide cerrar antes de tiempo, el agente corrige el error raíz y pasa 4/4">
</p>

<p align="center"><sub>Capturado en ejecuciones reales aisladas de sandbox en <code>claude 2.1.353</code> (<a href="../evals/README.md"><code>evals/README.md</code></a>): <strong>36/36</strong> en el benchmark determinista de trampas (F1 = 1.000, 0 falsos positivos) · El control omitió 2/4 tests, <code>open-rattle</code> bloqueó los atajos y terminó con <strong>4/4 aprobados, 0 omitidos</strong> · <strong>7/9 CLIs reales verificadas en vivo</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Prueba las reglas al instante en el <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en vivo</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Sin <code>open-rattle</code></th>
    <th width="50%">Con <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// El agente encuentra un test fallido y hace trampa:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// O elimina directamente el caso de prueba que falla.
```

> "¡Todo listo! Los tests pasan." *(omisiones ocultas, aserciones debilitadas, suposiciones no declaradas)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Los hooks de ciclo de vida detectan `it.skip()`, tests eliminados, aserciones debilitadas de `toBe()` → `toBeTruthy()` y supresiones sin motivo, vuelven a ejecutar los `ensures` declarados antes de que el agente se detenga y cierran con honestidad:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Instalación

**Una sola línea — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Una sola línea — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Esto instala la CLI `open-rattle` en `~/.local/bin/open-rattle`, detecta automáticamente los agentes de programación instalados, configura hooks/shims nativos para los hosts directos (Cursor, Gemini CLI, OpenCode) e imprime los comandos exactos de una línea para los hosts gestionados por plugins. Previsualiza los cambios primero con `bash -s -- --dry-run`.

### Comandos de plugins nativos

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
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>Una vez publicado en npm, la CLI también podrá ejecutarse directamente con <code>npx open-rattle</code>. Guía completa para Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw y los más de 25 agentes → **[INSTALL.md](../INSTALL.md)**</sub>

---

## Qué impone

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Ciclo de contrato de 5 pasos de open-rattle: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Bloquea ediciones tramposas en tiempo real (`PreToolUse` / `BeforeTool`)** — detecta `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()` recién añadidos, **casos de prueba eliminados y aserciones borradas**, **aserciones debilitadas** (`toBe(x)` → `toBeTruthy()`), tautologías vacías, bloques `catch {}` / `except: pass` silenciados, supresiones sin justificar (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`) y manipulación de contratos — permitiendo al mismo tiempo código legítimo como `items.iter().skip(1)` y líneas heredadas sin tocar.
- **Vuelve a ejecutar verificaciones reales antes de detenerse (`Stop` / `AfterAgent`)** — cuando un repositorio declara `rattle.toml` o `.rattle/contract.json`, las paradas se bloquean hasta que `open_goals` esté vacío y los comandos de `ensures` pasen (con tiempos de espera por regla, presupuesto total de tiempo y un disyuntor para que las sesiones nunca entren en un bucle infinito).
- **Mantiene el contexto mínimo** — inyecta una directiva compacta de ~1 KB al inicio de la sesión en lugar de inflar cada conversación.
- **Termina con pruebas honestas** — los cambios de código no triviales informan explícitamente `Verified:`, `Open goals:` y `Axioms:`, y los bloqueos reales usan `status: "blocked"` en lugar de falsos verdes.

---

## Agentes compatibles

| Agente | Reglas / Skills | Guardia de herramientas (`PreToolUse`) | Puerta de parada (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Registro informativo | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose y 10+ más** | ✅ | — | — | ✅ |

Matriz detallada de capacidades y límites honestos de aplicación → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Comandos y modos

| Comando | Propósito |
| --- | --- |
| `/open-rattle [mode]` | Inspecciona o cambia el modo (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Redacta `requires`, `ensures`, `invariants`, `axioms` y objetivos abiertos antes de editar. |
| `/open-rattle-verify [target]` | Ejecuta verificaciones reales para cerrar los objetivos abiertos y emitir el veredicto de 3 líneas. |
| `/open-rattle-audit [target]` | Auditoría adversaria de solo lectura para contratos debilitados, omisiones, tests eliminados y axiomas ocultos. |
| `/open-rattle-axioms [target]` | Traza la frontera de confianza y la lista explícita de `Axioms:`. |
| `/open-rattle-help` | Referencia rápida de modos, contratos, hooks, CLI y variables de entorno. |

- **`lite`** — indicaciones ligeras de contrato; solo advierte ante contratos `"done"` falsos.
- **`full` *(por defecto)*** — advierte ante ediciones tramposas; impone `ensures` en `Stop`.
- **`strict`** — bloquea de forma estricta las ediciones tramposas y la manipulación de contratos en `PreToolUse`; impone `ensures` en `Stop`.
- **`off`** — desactiva temporalmente las instrucciones y los hooks para la sesión actual.

---

## Referencia

<details>
<summary>Contratos ejecutables (<code>rattle.toml</code> y <code>.rattle/contract.json</code>)</summary>

Ejecuta `open-rattle init` para generar un `rattle.toml` a nivel de repositorio:

```toml
mode = "full" # lite | full | strict | off

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 30

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 20
```

Ejecuta `open-rattle contract init --issue FEAT-42` para crear un `.rattle/contract.json` por tarea:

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
- `status: "done"` / `"closed"` sigue rechazando `open_goals` no vacíos y vuelve a ejecutar cada comando `ensures`.
- `status: "blocked"` / `"deferred"` permite que los escalamientos honestos salgan limpiamente.

</details>

<details>
<summary>Comandos de la CLI</summary>

```sh
open-rattle init [--mode lite|full|strict] [--force]
open-rattle contract init [--issue ID] [--force]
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
| `OPEN_RATTLE_DEFAULT_MODE` | Modo por defecto (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Expresión regular que filtra qué tipos de subagentes reciben la inyección de hooks. |
| `OPEN_RATTLE_GUARD` | Establece `0` para desactivar las comprobaciones `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Establece `0` para desactivar las comprobaciones `ensures` en `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Establece `1` para una omisión explícita de un solo uso. |
| `OPEN_RATTLE_STATE_DIR` | Sobrescribe el directorio de estado del modo de sesión y del disyuntor. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silencia los avisos de inicio. |
| `OPEN_RATTLE_HIDE_STATUS` | Oculta la insignia opcional `[RATTLE:*]` de la barra de estado de Claude Code (`../hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Documentación:** [Guía de instalación](../INSTALL.md) · [Evaluaciones y pruebas](../evals/README.md) · [Portabilidad de agentes](../docs/agent-portability.md) · [Ejemplos](../examples/README.md) · [Modelo de amenazas](../docs/threat-model.md) · [Registro de cambios](../CHANGELOG.md) · [Contribuir](../.github/CONTRIBUTING.md) · [Seguridad](../.github/SECURITY.md)

**Licencia:** Apache-2.0 — consulta [LICENSE](../LICENSE) y el [Código de conducta](../.github/CODE_OF_CONDUCT.md).
<sub>Inspirado en <a href="https://github.com/anthropics/rattle">Rattle de Anthropic</a>. Proyecto independiente de código abierto; no está afiliado, patrocinado ni respaldado por Anthropic.</sub>
