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

<p><strong>Empêchez votre agent de code IA de simuler des tests au vert.</strong></p>

<p><sub>Garde-fous pilotés par contrat et vérification d'arrêt (Stop-gate) pour Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes et plus de 25 agents de code.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Essayer le Playground en direct"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 des 9 CLI vérifiées en direct, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licence Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en direct</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#démo-en-direct">Démo</a> ·
  <a href="#ce-quil-applique">Fonctionnement</a> ·
  <a href="#agents-pris-en-charge">Agents pris en charge</a> ·
  <a href="#commandes-et-modes">Commandes</a> ·
  <a href="#référence">Référence</a> ·
  <a href="../evals/README.md">Évaluations et preuves</a> ·
  <a href="../examples/README.md">Exemples</a>
</p>

</div>

---

## Démo en direct

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Session réelle de sandbox Claude Code : PreToolUse d'open-rattle bloque test.skip(), la porte Stop bloque un arrêt prématuré, l'agent corrige le bug racine et passe 4/4">
</p>

<p align="center"><sub>Capturé depuis de vraies exécutions isolées en sandbox <code>claude 2.1.353</code> (<a href="../evals/README.md"><code>evals/README.md</code></a>) : <strong>36/36</strong> sur le benchmark déterministe de triche (F1 = 1.000, 0 faux positif) · Le contrôle a ignoré 2/4 tests, <code>open-rattle</code> a bloqué les raccourcis et terminé à <strong>4/4 réussis, 0 ignoré</strong> · <strong>7/9 CLI réelles vérifiées en direct</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Testez les règles instantanément dans le <a href="https://jjongguet.github.io/open-rattle/#playground">Playground en direct</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Sans <code>open-rattle</code></th>
    <th width="50%">Avec <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// L'agent tombe sur un test en échec et triche :
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Ou supprime carrément le cas de test qui échoue.
```

> « C'est terminé ! Les tests passent. » *(tests ignorés cachés, assertions affaiblies, hypothèses non déclarées)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Les hooks de cycle de vie détectent `it.skip()`, les tests supprimés, les assertions affaiblies (`toBe()` → `toBeTruthy()`) et les suppressions nues, relancent les `ensures` déclarés avant l'arrêt de l'agent et concluent honnêtement :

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

**Une ligne — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Une ligne — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Installe la CLI `open-rattle` dans `~/.local/bin/open-rattle`, détecte automatiquement les agents de code installés, configure les hooks/shims natifs pour les hôtes directs (Cursor, Gemini CLI, OpenCode) et affiche les commandes exactes en une ligne pour les hôtes gérés par plugins. Prévisualisez d'abord les changements avec `bash -s -- --dry-run`.

### Commandes de plugins natifs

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
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>Une fois publiée sur npm, la CLI pourra également être exécutée directement via <code>npx open-rattle</code>. Configuration complète pour Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw et les 25+ agents → **[INSTALL.md](../INSTALL.md)**</sub>

---

## Ce qu'il applique

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Boucle contractuelle open-rattle en 5 étapes : Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Bloque les modifications frauduleuses en temps réel (`PreToolUse` / `BeforeTool`)** — intercepte les nouveaux `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`, les **cas de test et assertions supprimés**, les **assertions affaiblies** (`toBe(x)` → `toBeTruthy()`), les tautologies vides, les `catch {}` / `except: pass` silencieux, les suppressions sans justification (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`) et les altérations de contrat — tout en autorisant le code légitime comme `items.iter().skip(1)` et les lignes existantes non modifiées.
- **Relance les vraies vérifications avant l'arrêt (`Stop` / `AfterAgent`)** — lorsqu'un dépôt déclare `rattle.toml` ou `.rattle/contract.json`, l'arrêt est bloqué tant que `open_goals` n'est pas vide et que les commandes `ensures` ne réussissent pas (avec délais d'expiration par règle, budget de temps global et disjoncteur pour éviter toute boucle infinie).
- **Préserve un contexte minimal** — injecte une directive compacte d'environ 1 Ko au démarrage de la session au lieu d'alourdir chaque conversation.
- **Termine avec des preuves honnêtes** — les modifications non triviales affichent explicitement `Verified:`, `Open goals:` et `Axioms:`, et les blocages réels utilisent `status: "blocked"` plutôt que de faux résultats verts.

---

## Agents pris en charge

| Agent | Règles / Skills | Garde d'outils (`PreToolUse`) | Porte d'arrêt (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Journal consultatif | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose et 10+ autres** | ✅ | — | — | ✅ |

Matrice détaillée des capacités et limites réelles d'application → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Commandes et modes

| Commande | Objectif |
| --- | --- |
| `/open-rattle [mode]` | Inspecter ou changer le mode (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Rédiger `requires`, `ensures`, `invariants`, `axioms` et les objectifs ouverts avant d'éditer. |
| `/open-rattle-verify [target]` | Exécuter des vérifications réelles pour clore les objectifs ouverts et produire le verdict en 3 lignes. |
| `/open-rattle-audit [target]` | Audit contradictoire en lecture seule recherchant contrats affaiblis, tests ignorés ou supprimés et axiomes cachés. |
| `/open-rattle-axioms [target]` | Cartographier la frontière de confiance et la liste explicite `Axioms:`. |
| `/open-rattle-help` | Aide-mémoire des modes, contrats, hooks, commandes CLI et variables d'environnement. |

- **`lite`** — rappels contractuels légers ; avertit uniquement sur les faux contrats `"done"`.
- **`full` *(par défaut)*** — avertit sur les modifications frauduleuses ; impose `ensures` sur `Stop`.
- **`strict`** — bloque strictement les modifications frauduleuses et les altérations de contrat dans `PreToolUse` ; impose `ensures` sur `Stop`.
- **`off`** — désactive temporairement les instructions et les hooks pour la session en cours.

---

## Référence

<details>
<summary>Contrats exécutables (<code>rattle.toml</code> et <code>.rattle/contract.json</code>)</summary>

Exécutez `open-rattle init` pour générer un fichier `rattle.toml` à la racine du dépôt :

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

Exécutez `open-rattle contract init --issue FEAT-42` pour créer un `.rattle/contract.json` par tâche :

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
- `status: "done"` / `"closed"` rejette toujours les `open_goals` non vides et relance chaque commande `ensures`.
- `status: "blocked"` / `"deferred"` permet aux escalades honnêtes de se terminer proprement.

</details>

<details>
<summary>Commandes CLI</summary>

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
<summary>Variables d'environnement et badge de barre d'état</summary>

| Variable | Objectif |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Mode par défaut (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Expression régulière filtrant les types de sous-agents qui reçoivent l'injection des hooks. |
| `OPEN_RATTLE_GUARD` | Définir à `0` pour désactiver les contrôles `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Définir à `0` pour désactiver les vérifications `ensures` sur `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Définir à `1` pour un contournement explicite à usage unique. |
| `OPEN_RATTLE_STATE_DIR` | Remplace le répertoire d'état du mode de session et du disjoncteur. |
| `OPEN_RATTLE_QUIET_STARTUP` | Désactive les messages de démarrage. |
| `OPEN_RATTLE_HIDE_STATUS` | Masque le badge optionnel `[RATTLE:*]` dans la barre d'état de Claude Code (`../hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Docs :** [Guide d'installation](../INSTALL.md) · [Évaluations et preuves](../evals/README.md) · [Portabilité des agents](../docs/agent-portability.md) · [Exemples](../examples/README.md) · [Modèle de menaces](../docs/threat-model.md) · [Journal des modifications](../CHANGELOG.md) · [Contribuer](../.github/CONTRIBUTING.md) · [Sécurité](../.github/SECURITY.md)

**Licence :** Apache-2.0 — voir [LICENSE](../LICENSE) et le [Code de conduite](../.github/CODE_OF_CONDUCT.md).
<sub>Inspiré par <a href="https://github.com/anthropics/rattle">Rattle d'Anthropic</a>. Projet open source indépendant ; ni affilié, ni sponsorisé, ni approuvé par Anthropic.</sub>
