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

<p><strong>Verhindere, dass dein KI-Coding-Agent grüne Tests vortäuscht.</strong></p>

<p><sub>Contract-First-Leitplanken und Stop-Gate-Verifizierung für Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes und über 25 Coding-Agenten.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Live-Playground ausprobieren"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 von 9 CLIs live verifiziert, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0-Lizenz"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Live-Playground</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#live-demo">Demo</a> ·
  <a href="#was-erzwungen-wird">Funktionsweise</a> ·
  <a href="#unterstützte-agenten">Unterstützte Agenten</a> ·
  <a href="#befehle-und-modi">Befehle</a> ·
  <a href="#referenz">Referenz</a> ·
  <a href="../evals/README.md">Evals &amp; Nachweise</a> ·
  <a href="../examples/README.md">Beispiele</a>
</p>

</div>

---

## Live-Demo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Echte Claude-Code-Sandbox-Sitzung: open-rattle PreToolUse blockiert test.skip(), das Stop-Gate verhindert verfrühtes Beenden, der Agent behebt die Ursache und besteht 4/4">
</p>

<p align="center"><sub>Aufgezeichnet aus echten isolierten <code>claude 2.1.353</code>-Sandbox-Läufen (<a href="../evals/README.md"><code>evals/README.md</code></a>): <strong>36/36</strong> im deterministischen Cheat-Benchmark (F1 = 1.000, 0 Fehlalarme) · Die Kontrollgruppe übersprang 2/4 Tests, <code>open-rattle</code> blockierte Abkürzungen und schloss mit <strong>4/4 bestanden, 0 übersprungen</strong> ab · <strong>7/9 echte CLIs live verifiziert</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Regeln sofort im <a href="https://jjongguet.github.io/open-rattle/#playground">Live-Playground</a> testen.</sub></p>

---

<table>
  <tr>
    <th width="50%">Ohne <code>open-rattle</code></th>
    <th width="50%">Mit <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Der Agent stößt auf einen fehlschlagenden Test und schummelt:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Oder löscht den fehlschlagenden Testfall einfach komplett.
```

> „Alles erledigt! Tests laufen durch.“ *(versteckte Skips, abgeschwächte Assertions, unausgesprochene Annahmen)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Lifecycle-Hooks erkennen `it.skip()`, gelöschte Tests, abgeschwächte `toBe()` → `toBeTruthy()`-Assertions und nackte Unterdrückungen, führen deklarierte `ensures` vor dem Stoppen erneut aus und schließen ehrlich ab:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Installation

**Einzeiler — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Einzeiler — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Installiert die `open-rattle`-CLI nach `~/.local/bin/open-rattle`, erkennt installierte Coding-Agenten automatisch, richtet native Hooks/Shims für direkte Hosts (Cursor, Gemini CLI, OpenCode) ein und gibt exakte Einzeiler-Befehle für Plugin-verwaltete Hosts aus. Änderungen lassen sich vorab mit `bash -s -- --dry-run` prüfen.

### Native Plugin-Befehle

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
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>Sobald das Paket auf npm veröffentlicht ist, läuft die CLI auch direkt über <code>npx open-rattle</code>. Vollständige Einrichtung für Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw und alle 25+ Agenten → **[INSTALL.md](../INSTALL.md)**</sub>

---

## Was erzwungen wird

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="5-stufiger open-rattle-Vertragszyklus: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Blockiert Schummeleien in Echtzeit (`PreToolUse` / `BeforeTool`)** — erkennt neu hinzugefügte `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`, **gelöschte Testfälle und entfernte Assertions**, **abgeschwächte Assertions** (`toBe(x)` → `toBeTruthy()`), nichtssagende Tautologien, verschluckte `catch {}` / `except: pass`-Blöcke, nackte Unterdrückungen (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`) sowie Vertragsmanipulationen — während legitimer Code wie `items.iter().skip(1)` und unangetastete Altzeilen erlaubt bleiben.
- **Führt echte Prüfungen vor dem Stoppen erneut aus (`Stop` / `AfterAgent`)** — sobald ein Repository `rattle.toml` oder `.rattle/contract.json` deklariert, wird das Stoppen blockiert, bis `open_goals` leer ist und alle `ensures`-Befehle bestehen (mit Timeouts pro Regel, Gesamtzeitbudget und einem Circuit Breaker, damit Sitzungen nie in Endlosschleifen geraten).
- **Hält den Kontext schlank** — injiziert zum Sitzungsstart nur eine kompakte ~1-KB-Regel statt jedes Gespräch aufzublähen.
- **Endet mit ehrlichen Nachweisen** — nicht-triviale Codeänderungen melden explizit `Verified:`, `Open goals:` und `Axioms:`, und echte Blocker nutzen `status: "blocked"` statt vorgetäuschter grüner Ergebnisse.

---

## Unterstützte Agenten

| Agent | Regeln / Skills | Tool-Guard (`PreToolUse`) | Stop-Gate (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Hinweis-Log | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose & 10+ weitere** | ✅ | — | — | ✅ |

Detaillierte Funktionsmatrix und ehrliche Durchsetzungsgrenzen → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Befehle und Modi

| Befehl | Zweck |
| --- | --- |
| `/open-rattle [mode]` | Modus prüfen oder wechseln (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Vor dem Bearbeiten `requires`, `ensures`, `invariants`, `axioms` und offene Ziele entwerfen. |
| `/open-rattle-verify [target]` | Echte Prüfungen ausführen, offene Ziele schließen und das 3-zeilige Urteil ausgeben. |
| `/open-rattle-audit [target]` | Schreibgeschütztes adversarielles Audit für abgeschwächte Verträge, Skips, gelöschte Tests und versteckte Axiome. |
| `/open-rattle-axioms [target]` | Vertrauensgrenze und explizite `Axioms:`-Liste erfassen. |
| `/open-rattle-help` | Kurzreferenz für Modi, Verträge, Hooks, CLI und Umgebungsvariablen. |

- **`lite`** — schlanke Vertragshinweise; warnt nur bei falschen `"done"`-Verträgen.
- **`full` *(Standard)*** — warnt bei Schummeleien in Änderungen; erzwingt `ensures` bei `Stop`.
- **`strict`** — blockiert Schummeleien und Vertragsmanipulationen hart in `PreToolUse`; erzwingt `ensures` bei `Stop`.
- **`off`** — deaktiviert Anweisungen und Hooks vorübergehend für die aktuelle Sitzung.

---

## Referenz

<details>
<summary>Ausführbare Verträge (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

Führe `open-rattle init` aus, um eine Repository-weite `rattle.toml` anzulegen:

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
- `status: "done"` / `"closed"` lehnt nicht-leere `open_goals` weiterhin ab und führt jeden `ensures`-Befehl erneut aus.
- `status: "blocked"` / `"deferred"` lässt ehrliche Eskalationen sauber beenden.

</details>

<details>
<summary>CLI-Befehle</summary>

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
<summary>Umgebungsvariablen &amp; Statusleisten-Badge</summary>

| Variable | Zweck |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Standardmodus (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex zur Filterung, welche Subagenten-Typen Hook-Injektionen erhalten. |
| `OPEN_RATTLE_GUARD` | Auf `0` setzen, um `PreToolUse` / `BeforeTool`-Prüfungen zu deaktivieren. |
| `OPEN_RATTLE_ENSURES` | Auf `0` setzen, um `ensures`-Prüfungen bei `Stop` / `AfterAgent` zu deaktivieren. |
| `OPEN_RATTLE_BYPASS` | Auf `1` setzen für einen expliziten einmaligen Bypass. |
| `OPEN_RATTLE_STATE_DIR` | Überschreibt das Statusverzeichnis für Sitzungsmodus und Circuit Breaker. |
| `OPEN_RATTLE_QUIET_STARTUP` | Unterdrückt Startmeldungen. |
| `OPEN_RATTLE_HIDE_STATUS` | Blendet das optionale Claude-Code-Statusleisten-Badge `[RATTLE:*]` aus (`../hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Doku:** [Installationsanleitung](../INSTALL.md) · [Evals & Nachweise](../evals/README.md) · [Agenten-Portabilität](../docs/agent-portability.md) · [Beispiele](../examples/README.md) · [Bedrohungsmodell](../docs/threat-model.md) · [Changelog](../CHANGELOG.md) · [Mitwirken](../.github/CONTRIBUTING.md) · [Sicherheit](../.github/SECURITY.md)

**Lizenz:** Apache-2.0 — siehe [LICENSE](../LICENSE) und den [Verhaltenskodex](../.github/CODE_OF_CONDUCT.md).
<sub>Inspiriert von <a href="https://github.com/anthropics/rattle">Anthropics Rattle</a>. Unabhängiges Open-Source-Projekt; nicht verbunden mit, gesponsert von oder unterstützt durch Anthropic.</sub>
