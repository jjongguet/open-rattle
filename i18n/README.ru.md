<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <a href="./README.zh-CN.md">简体中文</a> |
  <a href="./README.es.md">Español</a> |
  <a href="./README.fr.md">Français</a> |
  <a href="./README.de.md">Deutsch</a> |
  <a href="./README.pt-BR.md">Português (Brasil)</a> |
  <strong>Русский</strong> |
  <a href="./README.it.md">Italiano</a>
</p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg">
  <img src="../assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Не позволяйте ИИ-агенту подделывать зелёные тесты.</strong></p>

<p><sub>Контрактные защитные механизмы и Stop-gate верификация для Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes и ещё 25+ агентов разработки.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Релиз"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Открыть живой Playground"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 из 9 CLI проверены вживую, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Лицензия Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Живой Playground</a> ·
  <a href="#установка">Установка</a> ·
  <a href="#живое-демо">Демо</a> ·
  <a href="#что-проверяется">Как это работает</a> ·
  <a href="#поддерживаемые-агенты">Поддерживаемые агенты</a> ·
  <a href="#команды-и-режимы">Команды</a> ·
  <a href="#справочник">Справочник</a> ·
  <a href="../evals/README.md">Оценки и доказательства</a> ·
  <a href="../examples/README.md">Примеры</a>
</p>

</div>

---

## Живое демо

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Реальная сессия в песочнице Claude Code: PreToolUse open-rattle блокирует test.skip(), Stop gate останавливает преждевременное завершение, агент исправляет корневой баг и проходит 4/4">
</p>

<p align="center"><sub>Записано в реальных изолированных запусках песочницы <code>claude 2.1.353</code> (<a href="../evals/README.md"><code>evals/README.md</code></a>): детерминированный бенчмарк читов <strong>36/36</strong> (F1 = 1.000, 0 ложных срабатываний) · Контрольный запуск пропустил 2/4 теста, а <code>open-rattle</code> заблокировал обходные пути и завершился с <strong>4/4 пройдено, 0 пропущено</strong> · <strong>7/9 реальных CLI проверены вживую</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Попробуйте правила прямо сейчас в <a href="https://jjongguet.github.io/open-rattle/#playground">живом Playground</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Без <code>open-rattle</code></th>
    <th width="50%">С <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Агент натыкается на падающий тест и жульничает:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Или вообще удаляет упавший тест-кейс.
```

> «Всё готово! Тесты проходят.» *(скрытые skip, ослабленные проверки, невысказанные допущения)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Хуки жизненного цикла ловят `it.skip()`, удалённые тесты, ослабление `toBe()` → `toBeTruthy()` и голые подавления предупреждений, повторно запускают объявленные `ensures` перед остановкой агента и честно завершают задачу:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Установка

**Одной командой — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Одной командой — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Скрипт устанавливает CLI `open-rattle` в `~/.local/bin/open-rattle`, автоматически определяет установленные ИИ-агенты, подключает нативные хуки и шимы для прямых хостов (Cursor, Gemini CLI, OpenCode) и выводит точные однострочные команды для хостов с управлением через плагины. Предпросмотр изменений: `bash -s -- --dry-run`.

### Команды нативных плагинов

```bash
# Claude Code (внутри сессии)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI и Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — установка из локального каталога
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (после установки CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (аудит diff в PR — без лишних зависимостей)
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>После публикации в npm CLI также будет запускаться напрямую через <code>npx open-rattle</code>. Полная настройка для Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw и всех 25+ агентов → **[INSTALL.md](../INSTALL.md)**</sub>

---

## Что проверяется

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="5-шаговый контрактный цикл open-rattle: Контракт, Изоляция, Защита, Повторный запуск, Вердикт">
</picture>
</div>

- **Блокирует нечестные правки в реальном времени (`PreToolUse` / `BeforeTool`)** — обнаруживает новые `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`, **удалённые тесты и снятые проверки**, **ослабленные проверки** (`toBe(x)` → `toBeTruthy()`), пустые тавтологии, проглоченные `catch {}` / `except: pass`, голые подавления (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`) и подмену контрактов — при этом пропуская легитимный код вроде `items.iter().skip(1)` и нетронутые устаревшие строки.
- **Повторно запускает реальные проверки перед остановкой (`Stop` / `AfterAgent`)** — если в репозитории объявлены `rattle.toml` или `.rattle/contract.json`, остановка блокируется до тех пор, пока `open_goals` не опустеет и все команды `ensures` не завершатся успешно (с таймаутами на правило, общим бюджетом времени и автоматическим предохранителем circuit breaker, исключающим бесконечные циклы).
- **Бережёт контекст** — внедряет компактную директиву ~1 КБ на старте сессии вместо раздувания каждого диалога.
- **Завершает работу с честным доказательством** — нетривиальные изменения кода явно выводят `Verified:`, `Open goals:` и `Axioms:`, а реальные блокеры используют `status: "blocked"` вместо фальшивых зелёных результатов.

---

## Поддерживаемые агенты

| Агент | Правила / Навыки | Защита инструментов (`PreToolUse`) | Stop Gate (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Информационный лог | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose и ещё 10+** | ✅ | — | — | ✅ |

Подробная матрица возможностей и честные границы контроля → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Команды и режимы

| Команда | Назначение |
| --- | --- |
| `/open-rattle [mode]` | Просмотр или переключение режима (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Составляет `requires`, `ensures`, `invariants`, `axioms` и open goals перед правками. |
| `/open-rattle-verify [target]` | Запускает реальные проверки для закрытия open goals и выводит 3-строчный вердикт. |
| `/open-rattle-audit [target]` | Состязательный аудит в режиме «только чтение»: ослабленные контракты, skip, удалённые тесты и скрытые аксиомы. |
| `/open-rattle-axioms [target]` | Описывает границу доверия и явный список `Axioms:`. |
| `/open-rattle-help` | Краткая справка по режимам, контрактам, хукам, CLI и переменным окружения. |

- **`lite`** — облегчённые контрактные подсказки; предупреждает только о ложном статусе `"done"` в контрактах.
- **`full` *(по умолчанию)*** — предупреждает о нечестных правках; проверяет `ensures` при остановке.
- **`strict`** — жёстко блокирует нечестные правки и подмену контрактов в `PreToolUse`; проверяет `ensures` при остановке.
- **`off`** — временно отключает инструкции и хуки для текущей сессии.

---

## Справочник

<details>
<summary>Исполняемые контракты (<code>rattle.toml</code> и <code>.rattle/contract.json</code>)</summary>

Выполните `open-rattle init`, чтобы создать `rattle.toml` на уровне репозитория:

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

Выполните `open-rattle contract init --issue FEAT-42` для создания `.rattle/contract.json` под конкретную задачу:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` блокирует остановку и выводит невыполненные проверки.
- `status: "done"` / `"closed"` всё равно отклоняет непустой `open_goals` и повторно запускает каждую команду `ensures`.
- `status: "blocked"` / `"deferred"` позволяет честно эскалированным задачам завершиться без блокировки.

</details>

<details>
<summary>Команды CLI</summary>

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
<summary>Переменные окружения и значок строки состояния</summary>

| Переменная | Назначение |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Режим по умолчанию (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Регулярное выражение для выбора типов субагентов, получающих инъекцию хуков. |
| `OPEN_RATTLE_GUARD` | Значение `0` отключает проверки `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Значение `0` отключает проверки `ensures` в `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Значение `1` включает явный одноразовый обход. |
| `OPEN_RATTLE_STATE_DIR` | Переопределяет каталог состояния режима сессии и circuit breaker. |
| `OPEN_RATTLE_QUIET_STARTUP` | Подавляет уведомления при запуске. |
| `OPEN_RATTLE_HIDE_STATUS` | Скрывает необязательный значок `[RATTLE:*]` в строке состояния Claude Code (`../hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Документация:** [Руководство по установке](../INSTALL.md) · [Оценки и доказательства](../evals/README.md) · [Портируемость между агентами](../docs/agent-portability.md) · [Примеры](../examples/README.md) · [Модель угроз](../docs/threat-model.md) · [Журнал изменений](../CHANGELOG.md) · [Участие в разработке](../.github/CONTRIBUTING.md) · [Безопасность](../.github/SECURITY.md)

**Лицензия:** Apache-2.0 — см. [LICENSE](../LICENSE) и [Кодекс поведения](../.github/CODE_OF_CONDUCT.md).
<sub>Вдохновлено проектом <a href="https://github.com/anthropics/rattle">Rattle от Anthropic</a>. Независимый проект с открытым исходным кодом; не аффилирован с Anthropic, не спонсируется и не поддерживается ею.</sub>
