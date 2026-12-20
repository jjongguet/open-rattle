<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <a href="./README.zh-CN.md">简体中文</a> |
  <a href="./README.es.md">Español</a> |
  <a href="./README.fr.md">Français</a> |
  <a href="./README.de.md">Deutsch</a> |
  <a href="./README.pt-BR.md">Português (Brasil)</a> |
  <a href="./README.ru.md">Русский</a> |
  <strong>Italiano</strong>
</p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg">
  <img src="../assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Impedisci al tuo agente di coding IA di falsificare test verdi.</strong></p>

<p><sub>Guardrail basati su contratti e verifica Stop-gate per Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes e oltre 25 agenti di coding.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Prova il Playground dal vivo"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 su 9 CLI verificate dal vivo, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licenza Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground dal vivo</a> ·
  <a href="#installazione">Installazione</a> ·
  <a href="#demo-dal-vivo">Demo</a> ·
  <a href="#cosa-impone">Come funziona</a> ·
  <a href="#agenti-supportati">Agenti supportati</a> ·
  <a href="#comandi-e-modalità">Comandi</a> ·
  <a href="#riferimento">Riferimento</a> ·
  <a href="../evals/README.md">Valutazioni e prove</a> ·
  <a href="../examples/README.md">Esempi</a>
</p>

</div>

---

## Demo dal vivo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Sessione reale in sandbox di Claude Code: PreToolUse di open-rattle blocca test.skip(), Stop gate impedisce il completamento prematuro, l'agente corregge il bug alla radice e supera 4/4 test">
</p>

<p align="center"><sub>Acquisito da esecuzioni reali in sandbox isolata <code>claude 2.1.353</code> (<a href="../evals/README.md"><code>evals/README.md</code></a>): benchmark deterministico di trucchi <strong>36/36</strong> (F1 = 1.000, 0 falsi positivi) · Il controllo ha saltato 2/4 test, mentre <code>open-rattle</code> ha bloccato le scorciatoie e ha concluso con <strong>4/4 superati, 0 saltati</strong> · <strong>7/9 CLI reali verificate dal vivo</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Prova subito le regole nel <a href="https://jjongguet.github.io/open-rattle/#playground">Playground dal vivo</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Senza <code>open-rattle</code></th>
    <th width="50%">Con <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// L'agente incontra un test che fallisce e bara:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Oppure elimina del tutto il caso di test fallito.
```

> "Tutto fatto! I test passano." *(skip nascosti, asserzioni indebolite, presupposti non dichiarati)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Gli hook del ciclo di vita intercettano `it.skip()`, test eliminati, `toBe()` indebolito in `toBeTruthy()` e soppressioni generiche, rieseguono gli `ensures` dichiarati prima che l'agente si fermi e chiudono con onestà:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Installazione

**Una riga — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Una riga — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Installa la CLI `open-rattle` in `~/.local/bin/open-rattle`, rileva automaticamente gli agenti di coding installati, collega hook/shim nativi per gli host diretti (Cursor, Gemini CLI, OpenCode) e stampa i comandi esatti su una riga per gli host gestiti tramite plugin. Visualizza prima le modifiche con `bash -s -- --dry-run`.

### Comandi per plugin nativi

```bash
# Claude Code (all'interno della sessione)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI e Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — installazione da directory locale
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (dopo l'installazione della CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (audit del diff delle PR — zero dipendenze aggiuntive)
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>Una volta pubblicato su npm, la CLI funzionerà anche direttamente tramite <code>npx open-rattle</code>. Configurazione completa per Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw e tutti gli oltre 25 agenti → **[INSTALL.md](../INSTALL.md)**</sub>

---

## Cosa impone

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Ciclo di contratto in 5 passaggi di open-rattle: Contratto, Isola, Proteggi, Riesegui, Verdetto">
</picture>
</div>

- **Blocca le modifiche scorrette in tempo reale (`PreToolUse` / `BeforeTool`)** — intercetta nuovi `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`, **casi di test eliminati e asserzioni rimosse**, **asserzioni indebolite** (`toBe(x)` → `toBeTruthy()`), tautologie vacue, `catch {}` / `except: pass` inghiottiti, soppressioni generiche (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`) e manomissioni del contratto — consentendo al contempo codice legittimo come `items.iter().skip(1)` e righe legacy non modificate.
- **Riesegue verifiche reali prima dell'arresto (`Stop` / `AfterAgent`)** — quando un repository dichiara `rattle.toml` o `.rattle/contract.json`, l'arresto viene bloccato finché `open_goals` non è vuoto e i comandi `ensures` non passano (con timeout per regola, budget di tempo totale e circuit breaker affinché le sessioni non entrino mai in loop infiniti).
- **Mantiene il contesto compatto** — inietta una direttiva sintetica di ~1 KB all'avvio della sessione invece di appesantire ogni conversazione.
- **Chiude con prove oneste** — le modifiche di codice non banali riportano esplicitamente `Verified:`, `Open goals:` e `Axioms:`, e i blocchi reali usano `status: "blocked"` al posto di falsi verdi.

---

## Agenti supportati

| Agente | Regole / Skill | Guardia strumenti (`PreToolUse`) | Stop Gate (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Log informativo | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose e oltre 10 altri** | ✅ | — | — | ✅ |

Matrice dettagliata delle funzionalità e limiti reali di applicazione → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Comandi e modalità

| Comando | Scopo |
| --- | --- |
| `/open-rattle [mode]` | Ispeziona o cambia la modalità (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Prepara `requires`, `ensures`, `invariants`, `axioms` e open goals prima di modificare. |
| `/open-rattle-verify [target]` | Esegue verifiche reali per chiudere gli open goals ed emettere il verdetto di 3 righe. |
| `/open-rattle-audit [target]` | Audit avversariale in sola lettura per contratti indeboliti, skip, test eliminati e assiomi nascosti. |
| `/open-rattle-axioms [target]` | Mappa il confine di fiducia e l'elenco esplicito `Axioms:`. |
| `/open-rattle-help` | Riferimento rapido per modalità, contratti, hook, CLI e variabili d'ambiente. |

- **`lite`** — prompt leggeri per i contratti; avvisa solo in caso di falsi contratti `"done"`.
- **`full` *(predefinita)*** — avvisa sulle modifiche scorrette; impone `ensures` su Stop.
- **`strict`** — blocca rigidamente modifiche scorrette e manomissioni dei contratti in `PreToolUse`; impone `ensures` su Stop.
- **`off`** — disabilita temporaneamente istruzioni e hook per la sessione corrente.

---

## Riferimento

<details>
<summary>Contratti eseguibili (<code>rattle.toml</code> e <code>.rattle/contract.json</code>)</summary>

Esegui `open-rattle init` per generare un `rattle.toml` a livello di repository:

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

Esegui `open-rattle contract init --issue FEAT-42` per un `.rattle/contract.json` per singola attività:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` blocca lo Stop ed elenca i controlli non soddisfatti.
- `status: "done"` / `"closed"` rifiuta comunque un `open_goals` non vuoto e riesegue ogni comando `ensures`.
- `status: "blocked"` / `"deferred"` consente alle escalation oneste di terminare in modo pulito.

</details>

<details>
<summary>Comandi CLI</summary>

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
<summary>Variabili d'ambiente e badge della statusline</summary>

| Variabile | Scopo |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Modalità predefinita (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex che filtra quali tipi di subagent ricevono l'iniezione degli hook. |
| `OPEN_RATTLE_GUARD` | Imposta a `0` per disabilitare i controlli `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Imposta a `0` per disabilitare i controlli `ensures` in `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Imposta a `1` per un bypass esplicito monouso. |
| `OPEN_RATTLE_STATE_DIR` | Sovrascrive la directory di stato della modalità di sessione e del circuit breaker. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silenzia gli avvisi di avvio. |
| `OPEN_RATTLE_HIDE_STATUS` | Nasconde il badge opzionale `[RATTLE:*]` nella statusline di Claude Code (`../hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Documentazione:** [Guida all'installazione](../INSTALL.md) · [Valutazioni e prove](../evals/README.md) · [Portabilità tra agenti](../docs/agent-portability.md) · [Esempi](../examples/README.md) · [Modello di minaccia](../docs/threat-model.md) · [Changelog](../CHANGELOG.md) · [Contribuire](../.github/CONTRIBUTING.md) · [Sicurezza](../.github/SECURITY.md)

**Licenza:** Apache-2.0 — vedi [LICENSE](../LICENSE) e il [Codice di condotta](../.github/CODE_OF_CONDUCT.md).
<sub>Ispirato a <a href="https://github.com/anthropics/rattle">Rattle di Anthropic</a>. Progetto open-source indipendente; non affiliato, sponsorizzato né approvato da Anthropic.</sub>
