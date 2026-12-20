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

<p><strong>Hook di verifica orientati ai contratti per agenti di coding IA.</strong></p>

<p><sub>Ispirato a <a href="https://github.com/anthropics/rattle">Rattle di Anthropic</a>. A differenza di <code>anthropics/rattle</code> (un assistente di dimostrazione a tipi dipendenti e compilatore in anteprima di ricerca), <code>open-rattle</code> è un plugin leggero di hook/CLI senza dipendenze npm per gli agenti di coding quotidiani. <strong>Non</strong> è un verificatore di dimostrazioni formali e <strong>non</strong> è una sandbox.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Prova il Playground dal vivo"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licenza Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground dal vivo</a> ·
  <a href="#cosa-impone-vs-cosa-non-fa">Confini</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#installazione">Installazione</a> ·
  <a href="#agenti-supportati">Agenti supportati</a> ·
  <a href="#comandi-e-modalità">Comandi</a> ·
  <a href="#riferimento">Riferimento</a> ·
  <a href="../evals/README.md">Valutazioni</a> ·
  <a href="../examples/README.md">Esempi</a>
</p>

</div>

---

## Cosa impone vs. cosa non fa

| Cosa impone | Cosa NON fa |
| --- | --- |
| Analizza l'output reale dei test runner (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`) e fallisce se `skipped > 0` o `todo > 0` anche con codice di uscita `0` (più controllo opzionale `.rattle/baseline.json`). | Dimostrazioni matematiche o formali di correttezza del programma. |
| Gate git-diff su `Stop` e `audit` per `immutable_tests` / `immutable_paths` e file di test eliminati. | Sandboxing del sistema operativo o intercettazione di syscall/rete. |
| Blocca `status: "done"` / `"closed"` se `checks` non sono soddisfatti o `open_goals` non è vuoto, e verifica manomissioni di `rattle.toml` / `.rattle/contract.json`. | Individuare ogni bug semantico o valore restituito hardcoded. |
| Guardia `PreToolUse` anti-trucchi best-effort (`full` **avvisa** per impostazione predefinita; `strict` **blocca**). | Impedire a un utente shell privilegiato di impostare variabili di bypass (`status: "blocked"` è cooperativo; il circuit breaker di `Stop` fallisce aperto dopo 3 blocchi consecutivi). |

---

## Demo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Sessione isolata in sandbox di Claude Code: PreToolUse di open-rattle blocca test.skip(), Stop gate impedisce il completamento prematuro e l'agente corregge il bug passando 4/4">
</p>

<p align="center"><sub>Acquisito da una sessione isolata in sandbox di Claude Code (dettagli in <a href="../evals/README.md"><code>evals/README.md</code></a>): <code>PreToolUse</code> in modalità <code>strict</code> ha bloccato <code>test.skip()</code>, e il gate <code>Stop</code> ha impedito di chiudere finché i test non sono passati 4/4 con 0 saltati. Prova gli snippet nel <a href="https://jjongguet.github.io/open-rattle/#playground">Playground dal vivo</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Senza guardrail</th>
    <th width="50%">Con <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// L'agente incontra un test fallito e lo salta o lo indebolisce:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Oppure elimina completamente il file di test fallito.
```

> "Tutto fatto! I test passano." *(skip nascosti, asserzioni indebolite, presupposti non dichiarati)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` segnala o blocca le scorciatoie comuni, `Stop` / `audit` analizza l'output reale dei test e controlla `immutable_tests`, e le risposte si chiudono con:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Installazione

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Installa la CLI `open-rattle` in `~/.local/bin/open-rattle`, rileva gli agenti installati, collega hook/shim diretti (Cursor, Gemini CLI, OpenCode) e stampa i comandi per gli host gestiti da plugin. Visualizza prima le modifiche con `bash -s -- --dry-run`.

### Comandi per plugin nativi e host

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
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Non ancora pubblicato su npm — usa l'installer, il marketplace o i comandi <code>git clone</code> sopra. Guida completa → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## Come funziona

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Ciclo di contratto in 5 passaggi di open-rattle: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Guardia `PreToolUse` / `BeforeTool` best-effort** — individua nuovi `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, test e asserzioni eliminati, asserzioni indebolite (`toBe(x)` → `toBeTruthy()`), tautologie, `catch {}` / `except: pass`, soppressioni generiche (`@ts-ignore`, `@ts-nocheck`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), mock relativi espliciti (`jest.mock`/`vi.mock`/`mock.module`) e manomissioni di contratto — consentendo `items.iter().skip(1)` e righe legacy non modificate. Avvisa in `full` (default); blocca in `strict`.
- **Verità a runtime e gate `Stop`** — quando un repository dichiara `rattle.toml` o `.rattle/contract.json`, `Stop` / `audit` blocca finché `open_goals` non è vuoto, `immutable_tests` / `immutable_paths` non sono puliti nel git diff e i comandi `ensures` non passano senza `skipped` / `todo` inattesi (più `.rattle/baseline.json` opzionale). Timeout per regola, budget totale (`20s` default) e circuit breaker a 3 blocchi prevengono loop infiniti.
- **Contesto compatto** — inietta ~1 KB di direttiva all'avvio anziché appesantire ogni conversazione.
- **Verdetto onesto** — le modifiche non banali riportano `Verified:`, `Open goals:` e `Axioms:`, e i blocchi reali usano `status: "blocked"` o `"deferred"`.

---

## Agenti supportati

I livelli distinguono chiaramente ciò che è verificato dal vivo, ciò che è cablato e ciò che offre solo regole/metadati.

### Livello 1 — Hook di ciclo di vita verificati dal vivo (7)

| Agente | Guardia strumenti | Gate Stop / verifica | Note |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Plugin + badge opzionale `[RATTLE:*]` (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Supporta `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | `hooks.json` radice + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Log informativo non bloccante `session.idle`; shim via `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Guardia e gate Stop in Python stdlib puro (senza Node.js). |
| **GitHub Copilot CLI** | `preToolUse` | — | Solo PreToolUse; nessun hook Stop. |
| **Pi / OmO 5.1** | `tool_call` | — | `/open-rattle-check` manuale; nessun hook Stop automatico. |

### Livello 2 — Adattatori cablati, bloccati da auth o non verificati dal vivo (3)

| Agente | Adattatore hook | Stato |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Cablato; richiede auth nelle esecuzioni sandbox locali. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Cablato; richiede auth nelle esecuzioni sandbox locali. |
| **Qoder** | `UserPromptSubmit`, iniezione subagent (`hooks/qoder-hooks.json`) | Cablato; non verificato dal vivo. |

### Livello 3 — Solo regole / skill / metadati portabili

Nessun hook runtime; abbinali a `open-rattle audit` / `open-rattle check` in locale o CI: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI** e **DeepSeek Harness (`dsh`)**.

Matrice dettagliata e limiti reali → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Comandi e modalità

| Comando | Scopo |
| --- | --- |
| `/open-rattle [mode]` | Ispeziona o cambia la modalità (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Prepara `requires`, `ensures`, `invariants`, `axioms` e open goals prima di modificare. |
| `/open-rattle-verify [target]` | Esegue verifiche reali per chiudere gli open goals ed emettere il verdetto di 3 righe. |
| `/open-rattle-audit [target]` | Audit avversariale in sola lettura per contratti indeboliti, skip, test eliminati e assiomi nascosti. |
| `/open-rattle-axioms [target]` | Mappa il confine di fiducia e l'elenco esplicito `Axioms:`. |
| `/open-rattle-help` | Riferimento rapido per modalità, contratti, hook, CLI e variabili d'ambiente. |

- **`lite`** — prompt leggeri; avvisa su qualsiasi problema di integrità del contratto.
- **`full` *(predefinita)*** — avvisa sulle modifiche scorrette; impone `ensures` e verifica dei test su `Stop`.
- **`strict`** — blocca rigidamente modifiche scorrette e manomissioni in `PreToolUse`; impone `ensures` e verifica dei test su `Stop`.
- **`off`** — disabilita temporaneamente istruzioni e hook per la sessione corrente.

---

## Riferimento

<details>
<summary>Contratti eseguibili (<code>rattle.toml</code> e <code>.rattle/contract.json</code>)</summary>

Esegui `open-rattle init` per generare `rattle.toml`:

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

Esegui `open-rattle contract init --issue FEAT-42` per `.rattle/contract.json`:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` blocca `Stop` ed elenca i controlli non soddisfatti.
- `status: "done"` / `"closed"` rifiuta `open_goals` non vuoti, esegue git diff (`immutable_tests` / `immutable_paths`) e riesegue ogni comando `ensures` (inclusa analisi output test e `.rattle/baseline.json` opzionale).
- `status: "blocked"` / `"deferred"` consente alle escalation oneste di terminare in modo cooperativo.

</details>

<details>
<summary>Comandi CLI</summary>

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
<summary>Variabili d'ambiente e badge della statusline</summary>

| Variabile | Scopo |
| --- | --- |
| `OPEN_RATTLE_MODE` | Sovrascrive la modalità attiva per la chiamata hook corrente. |
| `OPEN_RATTLE_DEFAULT_MODE` | Modalità predefinita (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex che filtra quali tipi di subagent ricevono gli hook. |
| `OPEN_RATTLE_GUARD` | Imposta a `0` per disabilitare `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Imposta a `0` per disabilitare `ensures` in `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Imposta a `1` per un bypass esplicito dell'operatore. |
| `OPEN_RATTLE_STATE_DIR` | Sovrascrive la directory di stato della sessione e del circuit breaker. |
| `OPEN_RATTLE_BIN_DIR` | Sovrascrive la directory di installazione CLI. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silenzia gli avvisi di avvio. |
| `OPEN_RATTLE_HIDE_STATUS` | Nasconde il badge opzionale `[RATTLE:*]` in Claude Code (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Documentazione:** [Guida all'installazione](../INSTALL.md) · [Valutazioni](../evals/README.md) · [Portabilità tra agenti](../docs/agent-portability.md) · [Esempi](../examples/README.md) · [Modello di minaccia](../docs/threat-model.md) · [Changelog](../CHANGELOG.md) · [Contribuire](../.github/CONTRIBUTING.md) · [Sicurezza](../.github/SECURITY.md)

**Licenza:** Apache-2.0 — vedi [LICENSE](../LICENSE) e il [Codice di condotta](../.github/CODE_OF_CONDUCT.md).
<sub>Ispirato a <a href="https://github.com/anthropics/rattle">Rattle di Anthropic</a>. Progetto open-source indipendente; non affiliato, sponsorizzato né approvato da Anthropic.</sub>
