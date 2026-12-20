<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <a href="./README.zh-CN.md">简体中文</a> |
  <a href="./README.es.md">Español</a> |
  <strong>Français</strong> |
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

<p><strong>Hooks de vérification pilotés par contrat pour agents de code IA.</strong></p>

<p><sub>Inspiré par <a href="https://github.com/anthropics/rattle">Rattle d'Anthropic</a>. Contrairement à <code>anthropics/rattle</code> (assistant de preuve à types dépendants et compilateur en aperçu de recherche), <code>open-rattle</code> est un plugin hooks/CLI léger et sans dépendance npm pour les agents de code du quotidien. Ce n'est <strong>pas</strong> un vérificateur de preuves formelles et ce n'est <strong>pas</strong> un sandbox.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Essayer le Playground en direct"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licence Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en direct</a> ·
  <a href="#ce-quil-applique-vs-ce-quil-ne-fait-pas">Limites</a> ·
  <a href="#démo">Démo</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#agents-pris-en-charge">Agents pris en charge</a> ·
  <a href="#commandes-et-modes">Commandes</a> ·
  <a href="#référence">Référence</a> ·
  <a href="../evals/README.md">Évaluations</a> ·
  <a href="../examples/README.md">Exemples</a>
</p>

</div>

---

## Ce qu'il applique vs. ce qu'il ne fait pas

| Ce qu'il applique | Ce qu'il NE fait PAS |
| --- | --- |
| Analyse la sortie réelle des runners de tests (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`) et échoue si `skipped > 0` ou `todo > 0` même avec un code de sortie `0` (plus contrôle optionnel `.rattle/baseline.json`). | Preuves mathématiques ou formelles de correction du programme. |
| Contrôle git-diff sur `Stop` et `audit` pour `immutable_tests` / `immutable_paths` et les fichiers de test supprimés. | Isolation OS (sandbox) ou interception des appels système/réseau. |
| Bloque `status: "done"` / `"closed"` si des `checks` ne sont pas satisfaits ou si `open_goals` n'est pas vide, et détecte l'altération de `rattle.toml` / `.rattle/contract.json`. | Détecter chaque bug sémantique ou valeur de retour codée en dur. |
| Garde `PreToolUse` anti-triche au mieux (`full` **avertit** par défaut ; `strict` **bloque**). | Empêcher un utilisateur shell privilégié de définir des variables de contournement (`status: "blocked"` est coopératif ; le disjoncteur `Stop` s'ouvre après 3 blocages consécutifs). |

---

## Démo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Session isolée en sandbox Claude Code : PreToolUse d'open-rattle bloque test.skip(), Stop gate empêche un arrêt prématuré et l'agent corrige le bug pour passer 4/4">
</p>

<p align="center"><sub>Capturé dans une session isolée en sandbox Claude Code (détails dans <a href="../evals/README.md"><code>evals/README.md</code></a>) : <code>PreToolUse</code> en mode <code>strict</code> a bloqué <code>test.skip()</code>, et la porte <code>Stop</code> a empêché de terminer tant que les tests n'ont pas réussi à 4/4 avec 0 ignoré. Testez des extraits dans le <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en direct</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Sans garde-fous</th>
    <th width="50%">Avec <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// L'agent tombe sur un test en échec et l'ignore ou l'affaiblit :
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Ou supprime carrément le fichier de test en échec.
```

> « C'est terminé ! Les tests passent. » *(tests ignorés cachés, assertions affaiblies, hypothèses non déclarées)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` signale ou bloque les raccourcis courants, `Stop` / `audit` analyse la sortie réelle des tests et vérifie `immutable_tests`, puis conclut :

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

Installe la CLI `open-rattle` dans `~/.local/bin/open-rattle`, détecte les agents installés, configure les hooks/shims directs (Cursor, Gemini CLI, OpenCode) et affiche les commandes pour les hôtes gérés par plugins. Prévisualisez avec `bash -s -- --dry-run`.

### Commandes de plugins natifs et hôtes

```bash
# Claude Code (dans la session)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI et Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — installation depuis un répertoire local
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (après installation de la CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (audit de diff PR — aucune dépendance supplémentaire)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Pas encore publié sur npm — utilisez l'installateur, le marketplace ou les commandes <code>git clone</code> ci-dessus. Configuration complète → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## Fonctionnement

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Boucle contractuelle open-rattle en 5 étapes : Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Garde `PreToolUse` / `BeforeTool` au mieux** — détecte les nouveaux `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, les tests et assertions supprimés, les assertions affaiblies (`toBe(x)` → `toBeTruthy()`), les tautologies, les `catch {}` / `except: pass`, les suppressions nues (`@ts-ignore`, `@ts-nocheck`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), les mocks relatifs explicites (`jest.mock`/`vi.mock`/`mock.module`) et les altérations de contrat — tout en autorisant `items.iter().skip(1)` et les lignes existantes non modifiées. Avertit en `full` (défaut) ; bloque en `strict`.
- **Vérité à l'exécution et porte `Stop`** — lorsqu'un dépôt déclare `rattle.toml` ou `.rattle/contract.json`, `Stop` / `audit` bloque jusqu'à ce que `open_goals` soit vide, `immutable_tests` / `immutable_paths` soient intacts dans git diff et les commandes `ensures` passent sans `skipped` / `todo` inattendu (plus contrôle optionnel `.rattle/baseline.json`). Délais par règle, budget global (`20s` par défaut) et disjoncteur à 3 blocages évitent toute boucle infinie.
- **Contexte compact** — injecte ~1 Ko d'instructions au démarrage au lieu d'alourdir chaque conversation.
- **Verdict honnête** — les modifications non triviales indiquent `Verified:`, `Open goals:` et `Axioms:`, et les blocages réels utilisent `status: "blocked"` ou `"deferred"`.

---

## Agents pris en charge

Les niveaux distinguent clairement les hooks vérifiés en direct, les adaptateurs câblés et les hôtes règles/métadonnées uniquement.

### Niveau 1 — Hooks de cycle de vie vérifiés en direct (7)

| Agent | Garde d'outils | Porte Stop / vérification | Notes |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Plugin + badge optionnel `[RATTLE:*]` (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Prend en charge `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | `hooks.json` racine + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Journal `session.idle` non bloquant ; shim via `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Garde et porte Stop en Python stdlib pur (sans Node.js). |
| **GitHub Copilot CLI** | `preToolUse` | — | PreToolUse uniquement ; pas de hook Stop. |
| **Pi / OmO 5.1** | `tool_call` | — | `/open-rattle-check` manuel ; pas de hook Stop automatique. |

### Niveau 2 — Adaptateurs câblés, restreints par auth ou non vérifiés en direct (3)

| Agent | Adaptateur de hook | État |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Câblé ; nécessite auth dans les exécutions sandbox locales. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Câblé ; nécessite auth dans les exécutions sandbox locales. |
| **Qoder** | `UserPromptSubmit`, injection sous-agents (`hooks/qoder-hooks.json`) | Câblé ; non vérifié en direct. |

### Niveau 3 — Règles / skills / métadonnées portables uniquement

Pas de hooks d'exécution ; associez-les à `open-rattle audit` / `open-rattle check` en local ou en CI : **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI** et **DeepSeek Harness (`dsh`)**.

Matrice détaillée et limites d'application → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Commandes et modes

| Commande | Objectif |
| --- | --- |
| `/open-rattle [mode]` | Inspecter ou changer le mode (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Rédiger `requires`, `ensures`, `invariants`, `axioms` et les objectifs ouverts avant d'éditer. |
| `/open-rattle-verify [target]` | Exécuter des vérifications réelles pour clore les objectifs ouverts et produire le verdict en 3 lignes. |
| `/open-rattle-audit [target]` | Audit contradictoire en lecture seule recherchant contrats affaiblis, tests ignorés ou supprimés et axiomes cachés. |
| `/open-rattle-axioms [target]` | Cartographier la frontière de confiance et la liste explicite `Axioms:`. |
| `/open-rattle-help` | Aide-mémoire des modes, contrats, hooks, CLI et variables d'environnement. |

- **`lite`** — rappels légers ; avertit sur tout constat d'intégrité de contrat.
- **`full` *(par défaut)*** — avertit sur les modifications frauduleuses ; impose `ensures` et la vérité des tests sur `Stop`.
- **`strict`** — bloque strictement les modifications frauduleuses et altérations de contrat dans `PreToolUse` ; impose `ensures` et la vérité des tests sur `Stop`.
- **`off`** — désactive temporairement les instructions et les hooks pour la session en cours.

---

## Référence

<details>
<summary>Contrats exécutables (<code>rattle.toml</code> et <code>.rattle/contract.json</code>)</summary>

Exécutez `open-rattle init` pour créer `rattle.toml` :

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

Exécutez `open-rattle contract init --issue FEAT-42` pour créer `.rattle/contract.json` :

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` bloque `Stop` et liste les vérifications non satisfaites.
- `status: "done"` / `"closed"` rejette les `open_goals` non vides, exécute git diff (`immutable_tests` / `immutable_paths`) et relance chaque commande `ensures` (avec analyse de sortie des tests et `.rattle/baseline.json` optionnel).
- `status: "blocked"` / `"deferred"` permet aux escalades honnêtes de sortir de manière coopérative.

</details>

<details>
<summary>Commandes CLI</summary>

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
<summary>Variables d'environnement et badge de barre d'état</summary>

| Variable | Objectif |
| --- | --- |
| `OPEN_RATTLE_MODE` | Remplace le mode actif pour l'appel de hook courant. |
| `OPEN_RATTLE_DEFAULT_MODE` | Mode par défaut (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex filtrant les types de sous-agents recevant l'injection des hooks. |
| `OPEN_RATTLE_GUARD` | Définir à `0` pour désactiver `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Définir à `0` pour désactiver `ensures` sur `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Définir à `1` pour un contournement explicite opérateur. |
| `OPEN_RATTLE_STATE_DIR` | Remplace le répertoire d'état du mode de session et du disjoncteur. |
| `OPEN_RATTLE_BIN_DIR` | Remplace le répertoire d'installation CLI. |
| `OPEN_RATTLE_QUIET_STARTUP` | Désactive les messages de démarrage. |
| `OPEN_RATTLE_HIDE_STATUS` | Masque le badge optionnel `[RATTLE:*]` dans Claude Code (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Docs :** [Guide d'installation](../INSTALL.md) · [Évaluations](../evals/README.md) · [Portabilité des agents](../docs/agent-portability.md) · [Exemples](../examples/README.md) · [Modèle de menaces](../docs/threat-model.md) · [Journal des modifications](../CHANGELOG.md) · [Contribuer](../.github/CONTRIBUTING.md) · [Sécurité](../.github/SECURITY.md)

**Licence :** Apache-2.0 — voir [LICENSE](../LICENSE) et le [Code de conduite](../.github/CODE_OF_CONDUCT.md).
<sub>Inspiré par <a href="https://github.com/anthropics/rattle">Rattle d'Anthropic</a>. Projet open source indépendant ; ni affilié, ni sponsorisé, ni approuvé par Anthropic.</sub>
