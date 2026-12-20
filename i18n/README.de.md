<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <a href="./README.zh-CN.md">简体中文</a> |
  <a href="./README.es.md">Español</a> |
  <a href="./README.fr.md">Français</a> |
  <strong>Deutsch</strong> |
  <a href="./README.pt-BR.md">Português (Brasil)</a> |
  <a href="./README.ru.md">Русский</a> |
  <a href="./README.it.md">Italiano</a>
</p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg">
  <img src="../assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Contract-First-Verifizierungs-Hooks für KI-Coding-Agenten.</strong></p>

<p><sub>Inspiriert von <a href="https://github.com/anthropics/rattle">Anthropics Rattle</a>. Im Gegensatz zu <code>anthropics/rattle</code> (einem abhängig getypten Beweisassistenten und Compiler-Forschungsprojekt) ist <code>open-rattle</code> ein schlankes Hook-/CLI-Plugin ohne npm-Abhängigkeiten für alltägliche Coding-Agenten. Es ist <strong>kein</strong> formaler Beweisprüfer und <strong>keine</strong> Sandbox.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Live-Playground ausprobieren"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0-Lizenz"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Live-Playground</a> ·
  <a href="#was-erzwungen-wird-vs-was-nicht">Grenzen</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#unterstützte-agenten">Unterstützte Agenten</a> ·
  <a href="#befehle-und-modi">Befehle</a> ·
  <a href="#referenz">Referenz</a> ·
  <a href="../evals/README.md">Evals</a> ·
  <a href="../examples/README.md">Beispiele</a>
</p>

</div>

---

## Was erzwungen wird vs. was nicht

| Wird erzwungen | Wird NICHT getan |
| --- | --- |
| Parst echte Test-Runner-Ausgaben (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`) und schlägt bei `skipped > 0` oder `todo > 0` auch bei Exit-Code `0` fehl (zzgl. optionaler `.rattle/baseline.json`-Regressionsprüfung). | Mathematische oder formale Korrektheitsbeweise. |
| Git-Diff-Gate bei `Stop` und `audit` für `immutable_tests` / `immutable_paths` sowie gelöschte Testdateien. | OS-Sandboxing oder Syscall-/Netzwerk-Abfangen. |
| Blockiert `status: "done"` / `"closed"` bei unerfüllten `checks` oder nicht-leeren `open_goals` und prüft `rattle.toml` / `.rattle/contract.json` auf Manipulation. | Erkennen jedes semantischen Fehlers oder hartcodierter Rückgabewerte. |
| Best-Effort-`PreToolUse`-Anti-Cheat-Guard (`full` **warnt** standardmäßig; `strict` **blockiert hart**). | Verhindern, dass ein privilegierter Shell-Benutzer Bypass-Umgebungsvariablen setzt (`status: "blocked"` ist kooperativ; der `Stop`-Circuit-Breaker öffnet nach 3 aufeinanderfolgenden Blocks). |

---

## Demo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Isolierte Claude-Code-Sandbox-Sitzung: open-rattle PreToolUse blockiert test.skip(), das Stop-Gate verhindert verfrühtes Beenden und der Agent behebt den Fehler auf 4/4">
</p>

<p align="center"><sub>Aufgezeichnet aus einer isolierten Claude-Code-Sandbox-Sitzung (Details in <a href="../evals/README.md"><code>evals/README.md</code></a>): <code>PreToolUse</code> im Modus <code>strict</code> blockierte <code>test.skip()</code>, und das <code>Stop</code>-Gate verhinderte verfrühtes Beenden, bis die Unit-Tests 4/4 bei 0 übersprungenen bestanden. Teste Snippets im <a href="https://jjongguet.github.io/open-rattle/#playground">Live-Playground</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Ohne Leitplanken</th>
    <th width="50%">Mit <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Agent stößt auf einen fehlschlagenden Test und überspringt oder schwächt ihn ab:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Oder löscht die fehlschlagende Testdatei komplett.
```

> „Alles erledigt! Tests laufen durch.“ *(versteckte Skips, abgeschwächte Assertions, unausgesprochene Annahmen)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` meldet oder blockiert typische Abkürzungen, `Stop` / `audit` parst echte Testausgaben auf Skips/Regressionen und prüft `immutable_tests`, und Antworten schließen mit:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Installation

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Installiert die `open-rattle`-CLI nach `~/.local/bin/open-rattle`, erkennt installierte Coding-Agenten, richtet direkte Host-Hooks/Shims (Cursor, Gemini CLI, OpenCode) ein und gibt Befehle für Plugin-verwaltete Hosts aus. Vorabvorschau mit `bash -s -- --dry-run`.

### Native Plugin- und Host-Befehle

```bash
# Claude Code (innerhalb der Sitzung)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI & Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — Installation aus lokalem Verzeichnis
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (nach Installation der CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (PR-Diff-Audit — keine zusätzlichen Abhängigkeiten)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Noch nicht auf npm veröffentlicht — nutze den Installer, Marketplace oder die obigen <code>git clone</code>-Befehle. Vollständige Einrichtung → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## Funktionsweise

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="5-stufiger open-rattle-Vertragszyklus: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Best-Effort-`PreToolUse`/`BeforeTool`-Anti-Cheat-Guard** — erkennt neue `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, gelöschte Tests und Assertions, abgeschwächte Assertions (`toBe(x)` → `toBeTruthy()`), Tautologien, verschluckte `catch {}` / `except: pass`-Blöcke, nackte Unterdrückungen (`@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`), explizite relative Modul-Mocks (`jest.mock`/`vi.mock`/`mock.module`) und Vertragsmanipulationen — erlaubt legitimen Code wie `items.iter().skip(1)` und unangetastete Altzeilen. Warnt in `full` (Standard); blockiert hart in `strict`.
- **Laufzeit-Wahrheitsprüfung & `Stop`-Verifizierungs-Gate** — sobald `rattle.toml` oder `.rattle/contract.json` vorhanden ist, blockieren `Stop` / `audit`, bis `open_goals` leer ist, `immutable_tests` / `immutable_paths` im Git-Diff sauber sind und `ensures`-Befehle ohne unerwartete `skipped` / `todo`-Zahlen bestehen (zzgl. optionaler `.rattle/baseline.json`). Pro-Regel-Timeouts, Gesamtbudget (`20s` Standard) und ein 3-Block-Circuit-Breaker verhindern Endlosschleifen.
- **Kompakter Sitzungskontext** — injiziert zum Sitzungsstart nur eine ~1-KB-Direktive statt jede Nachricht aufzublähen.
- **Ehrliches Urteilsformat** — nicht-triviale Änderungen melden `Verified:`, `Open goals:` und `Axioms:`; echte Blocker nutzen `status: "blocked"` oder `"deferred"`.

---

## Unterstützte Agenten

Die Stufen unterscheiden klar zwischen live verifizierten Hooks, verdrahteten Adaptern und reinen Regel-/Metadaten-Hosts.

### Tier 1 — Live verifizierte Lifecycle-Hooks (7)

| Agent | Tool-Guard | Stop- / Prüf-Gate | Hinweise |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Plugin + optionales `[RATTLE:*]`-Statusleisten-Badge (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Unterstützt `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | Root-`hooks.json` + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Nicht-blockierendes `session.idle`-Hinweis-Log; Shim via `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Reiner Python-Stdlib-Guard und Stop-Gate (kein Node.js erforderlich). |
| **GitHub Copilot CLI** | `preToolUse` | — | Nur PreToolUse; kein Stop-Hook. |
| **Pi / OmO 5.1** | `tool_call` | — | Manuelles `/open-rattle-check`; kein automatischer Stop-Hook. |

### Tier 2 — Hook-Adapter verdrahtet, Auth-beschränkt oder ungetestet live (3)

| Agent | Hook-Adapter | Status |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Verdrahtet; in lokalen Sandbox-Läufen Auth-beschränkt. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Verdrahtet; in lokalen Sandbox-Läufen Auth-beschränkt. |
| **Qoder** | `UserPromptSubmit`, Subagenten-Injektion (`hooks/qoder-hooks.json`) | Verdrahtet; nicht live verifiziert. |

### Tier 3 — Nur portable Regeln / Skills / Metadaten

Keine Laufzeit-Hooks; lokal oder in CI mit `open-rattle audit` / `open-rattle check` kombinieren: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI** und **DeepSeek Harness (`dsh`)**.

Detaillierte Matrix und ehrliche Durchsetzungsgrenzen → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Befehle und Modi

| Befehl | Zweck |
| --- | --- |
| `/open-rattle [mode]` | Modus prüfen oder wechseln (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Vor dem Bearbeiten `requires`, `ensures`, `invariants`, `axioms` und offene Ziele entwerfen. |
| `/open-rattle-verify [target]` | Echte Prüfungen ausführen, offene Ziele schließen und das 3-zeilige Urteil ausgeben. |
| `/open-rattle-audit [target]` | Schreibgeschütztes adversarielles Audit für abgeschwächte Verträge, Skips, gelöschte Tests und versteckte Axiome. |
| `/open-rattle-axioms [target]` | Vertrauensgrenze und explizite `Axioms:`-Liste erfassen. |
| `/open-rattle-help` | Kurzreferenz für Modi, Verträge, Hooks, CLI und Umgebungsvariablen. |

- **`lite`** — schlanke Vertragshinweise; warnt bei jedem Vertragsintegritätsfund.
- **`full` *(Standard)*** — warnt bei Schummeleien; erzwingt `ensures` und Test-Wahrheitsprüfungen bei `Stop`.
- **`strict`** — blockiert Schummeleien und Vertragsmanipulationen hart in `PreToolUse`; erzwingt `ensures` und Test-Wahrheitsprüfungen bei `Stop`.
- **`off`** — deaktiviert Anweisungen und Hooks vorübergehend für die aktuelle Sitzung.

---

## Referenz

<details>
<summary>Ausführbare Verträge (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

Führe `open-rattle init` aus, um eine Repository-weite `rattle.toml` anzulegen:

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

Führe `open-rattle contract init --issue FEAT-42` aus, um eine aufgabenbezogene `.rattle/contract.json` zu erstellen:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` blockiert `Stop` und listet unerfüllte Prüfungen auf.
- `status: "done"` / `"closed"` lehnt nicht-leere `open_goals` ab, führt Git-Diff-Prüfungen (`immutable_tests` / `immutable_paths`) aus und führt jeden `ensures`-Befehl erneut aus (inkl. Testausgabe-Prüfung und optionaler `.rattle/baseline.json`).
- `status: "blocked"` / `"deferred"` lässt ehrliche Eskalationen kooperativ beenden.

</details>

<details>
<summary>CLI-Befehle</summary>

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
<summary>Umgebungsvariablen &amp; Statusleisten-Badge</summary>

| Variable | Zweck |
| --- | --- |
| `OPEN_RATTLE_MODE` | Überschreibt den aktiven Modus für den aktuellen Hook-Aufruf. |
| `OPEN_RATTLE_DEFAULT_MODE` | Standardmodus (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex zur Filterung, welche Subagenten-Typen Hook-Injektionen erhalten. |
| `OPEN_RATTLE_GUARD` | Auf `0` setzen, um `PreToolUse` / `BeforeTool`-Prüfungen zu deaktivieren. |
| `OPEN_RATTLE_ENSURES` | Auf `0` setzen, um `ensures`-Prüfungen bei `Stop` / `AfterAgent` zu deaktivieren. |
| `OPEN_RATTLE_BYPASS` | Auf `1` setzen für einen expliziten Operator-Bypass. |
| `OPEN_RATTLE_STATE_DIR` | Überschreibt das Statusverzeichnis für Sitzungsmodus und Circuit Breaker. |
| `OPEN_RATTLE_BIN_DIR` | Überschreibt das CLI-Installationsverzeichnis des Installers. |
| `OPEN_RATTLE_QUIET_STARTUP` | Unterdrückt Startmeldungen. |
| `OPEN_RATTLE_HIDE_STATUS` | Blendet das optionale Claude-Code-Statusleisten-Badge `[RATTLE:*]` aus (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Doku:** [Installationsanleitung](../INSTALL.md) · [Evals](../evals/README.md) · [Agenten-Portabilität](../docs/agent-portability.md) · [Beispiele](../examples/README.md) · [Bedrohungsmodell](../docs/threat-model.md) · [Changelog](../CHANGELOG.md) · [Mitwirken](../.github/CONTRIBUTING.md) · [Sicherheit](../.github/SECURITY.md)

**Lizenz:** Apache-2.0 — siehe [LICENSE](../LICENSE) und den [Verhaltenskodex](../.github/CODE_OF_CONDUCT.md).
<sub>Inspiriert von <a href="https://github.com/anthropics/rattle">Anthropics Rattle</a>. Unabhängiges Open-Source-Projekt; nicht verbunden mit, gesponsert von oder unterstützt durch Anthropic.</sub>
