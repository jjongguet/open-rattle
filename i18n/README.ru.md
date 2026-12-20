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

<p><strong>Контрактные хуки верификации для ИИ-агентов разработки.</strong></p>

<p><sub>Вдохновлено <a href="https://github.com/anthropics/rattle">Rattle от Anthropic</a>. В отличие от <code>anthropics/rattle</code> (ассистента доказательств с зависимыми типами и исследовательского превью компилятора), <code>open-rattle</code> — это лёгкий плагин с хуками и CLI без npm-зависимостей для повседневных агентов разработки. Это <strong>не</strong> инструмент формального доказательства и <strong>не</strong> песочница.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Релиз"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Открыть живой Playground"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Лицензия Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Живой Playground</a> ·
  <a href="#что-проверяется-и-чего-он-не-делает">Границы</a> ·
  <a href="#демо">Демо</a> ·
  <a href="#установка">Установка</a> ·
  <a href="#поддерживаемые-агенты">Поддерживаемые агенты</a> ·
  <a href="#команды-и-режимы">Команды</a> ·
  <a href="#справочник">Справочник</a> ·
  <a href="../evals/README.md">Оценки</a> ·
  <a href="../examples/README.md">Примеры</a>
</p>

</div>

---

## Что проверяется и чего он не делает

| Проверяет | НЕ делает |
| --- | --- |
| Разбирает реальный вывод тест-раннеров (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`) и падает при `skipped > 0` или `todo > 0` даже при коде возврата `0` (плюс опциональная проверка регрессий по `.rattle/baseline.json`). | Математических или формальных доказательств корректности программы. |
| Git-diff-контроль на `Stop` и `audit` для `immutable_tests` / `immutable_paths` и удалённых тестовых файлов. | Изоляции на уровне ОС (песочницы) или перехвата системных вызовов/сети. |
| Блокирует `status: "done"` / `"closed"` при невыполненных `checks` или непустом `open_goals` и отслеживает подмену `rattle.toml` / `.rattle/contract.json`. | Обнаружения любых семантических багов или захардкоженных возвращаемых значений. |
| Best-effort защита `PreToolUse` (по умолчанию `full` **предупреждает**; `strict` **блокирует**). | Запрета привилегированному пользователю shell выставлять переменные обхода (`status: "blocked"` — кооперативный выход; circuit breaker на `Stop` открывается после 3 блокировок подряд). |

---

## Демо

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Изолированная сессия песочницы Claude Code: PreToolUse open-rattle блокирует test.skip(), Stop gate останавливает преждевременное завершение и агент исправляет баг на 4/4">
</p>

<p align="center"><sub>Записано в изолированной сессии песочницы Claude Code (подробности в <a href="../evals/README.md"><code>evals/README.md</code></a>): <code>PreToolUse</code> в режиме <code>strict</code> заблокировал <code>test.skip()</code>, а <code>Stop</code> gate не дал завершиться до прохождения тестов 4/4 при 0 пропущенных. Проверьте примеры в <a href="https://jjongguet.github.io/open-rattle/#playground">живом Playground</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Без ограничений</th>
    <th width="50%">С <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Агент натыкается на падающий тест и пропускает или ослабляет его:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Или полностью удаляет упавший тестовый файл.
```

> «Всё готово! Тесты проходят.» *(скрытые skip, ослабленные проверки, невысказанные допущения)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` помечает или блокирует типичные обходные правки, `Stop` / `audit` разбирает реальный вывод тестов и проверяет `immutable_tests`, а ответ завершается так:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Установка

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Устанавливает CLI `open-rattle` в `~/.local/bin/open-rattle`, обнаруживает установленные агенты, подключает хуки/шимы для прямых хостов (Cursor, Gemini CLI, OpenCode) и выводит команды для хостов с управлением через плагины. Предпросмотр: `bash -s -- --dry-run`.

### Команды нативных плагинов и хостов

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
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Пока не опубликован в npm — используйте установщик, marketplace или команды <code>git clone</code> выше. Полная инструкция → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## Как это работает

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="5-шаговый контрактный цикл open-rattle: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Best-effort защита `PreToolUse` / `BeforeTool`** — выявляет новые `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, удалённые тесты и проверки, ослабленные проверки (`toBe(x)` → `toBeTruthy()`), тавтологии, `catch {}` / `except: pass`, голые подавления (`@ts-ignore`, `@ts-nocheck`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), явные относительные моки (`jest.mock`/`vi.mock`/`mock.module`) и подмену контрактов — при этом пропуская `items.iter().skip(1)` и нетронутые старые строки. Предупреждает в `full` (по умолчанию); блокирует в `strict`.
- **Проверка истинности во время выполнения и `Stop` gate** — при наличии `rattle.toml` или `.rattle/contract.json` `Stop` / `audit` блокирует завершение до очистки `open_goals`, чистого git diff для `immutable_tests` / `immutable_paths` и успешного выполнения `ensures` без неожиданных `skipped` / `todo` (плюс опциональный `.rattle/baseline.json`). Таймауты на правило, общий бюджет (`20s` по умолчанию) и circuit breaker на 3 блокировки предотвращают бесконечные циклы.
- **Компактный контекст** — внедряет директиву ~1 КБ на старте сессии вместо раздувания каждого диалога.
- **Честный вердикт** — нетривиальные изменения выводят `Verified:`, `Open goals:` и `Axioms:`, а реальные блокеры используют `status: "blocked"` или `"deferred"`.

---

## Поддерживаемые агенты

Уровни честно разделяют проверенные вживую хуки, подключённые адаптеры и хосты только с правилами/метаданными.

### Уровень 1 — Хуки жизненного цикла, проверенные вживую (7)

| Агент | Защита инструментов | Stop / проверка | Примечания |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Плагин + опциональный значок `[RATTLE:*]` (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Поддержка `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | Корневой `hooks.json` + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Неблокирующий лог `session.idle`; шим через `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Защита и Stop gate на чистом Python stdlib (без Node.js). |
| **GitHub Copilot CLI** | `preToolUse` | — | Только PreToolUse; хука Stop нет. |
| **Pi / OmO 5.1** | `tool_call` | — | Ручной `/open-rattle-check`; автоматического Stop-хука нет. |

### Уровень 2 — Адаптеры подключены, ограничены авторизацией или не проверены вживую (3)

| Агент | Адаптер хука | Статус |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Подключён; требует авторизации в локальной песочнице. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Подключён; требует авторизации в локальной песочнице. |
| **Qoder** | `UserPromptSubmit`, инъекция субагентов (`hooks/qoder-hooks.json`) | Подключён; не проверен вживую. |

### Уровень 3 — Только переносимые правила / навыки / метаданные

Без runtime-хуков; используйте вместе с `open-rattle audit` / `open-rattle check` локально или в CI: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI** и **DeepSeek Harness (`dsh`)**.

Подробная матрица и честные границы → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Команды и режимы

| Команда | Назначение |
| --- | --- |
| `/open-rattle [mode]` | Просмотр или переключение режима (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Составляет `requires`, `ensures`, `invariants`, `axioms` и open goals перед правками. |
| `/open-rattle-verify [target]` | Запускает реальные проверки для закрытия open goals и выводит 3-строчный вердикт. |
| `/open-rattle-audit [target]` | Состязательный аудит «только чтение»: ослабленные контракты, skip, удалённые тесты и скрытые аксиомы. |
| `/open-rattle-axioms [target]` | Описывает границу доверия и явный список `Axioms:`. |
| `/open-rattle-help` | Краткая справка по режимам, контрактам, хукам, CLI и переменным окружения. |

- **`lite`** — облегчённые подсказки; предупреждает о любом нарушении целостности контракта.
- **`full` *(по умолчанию)*** — предупреждает о нечестных правках; проверяет `ensures` и истинность тестов на `Stop`.
- **`strict`** — жёстко блокирует нечестные правки и подмену в `PreToolUse`; проверяет `ensures` и истинность тестов на `Stop`.
- **`off`** — временно отключает инструкции и хуки для текущей сессии.

---

## Справочник

<details>
<summary>Исполняемые контракты (<code>rattle.toml</code> и <code>.rattle/contract.json</code>)</summary>

Выполните `open-rattle init`, чтобы создать `rattle.toml`:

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

Выполните `open-rattle contract init --issue FEAT-42` для `.rattle/contract.json`:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` блокирует `Stop` и выводит невыполненные проверки.
- `status: "done"` / `"closed"` отклоняет непустой `open_goals`, выполняет git diff (`immutable_tests` / `immutable_paths`) и повторно запускает каждую команду `ensures` (включая разбор вывода тестов и опциональный `.rattle/baseline.json`).
- `status: "blocked"` / `"deferred"` позволяет честно эскалированным задачам завершиться кооперативно.

</details>

<details>
<summary>Команды CLI</summary>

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
<summary>Переменные окружения и значок строки состояния</summary>

| Переменная | Назначение |
| --- | --- |
| `OPEN_RATTLE_MODE` | Переопределяет активный режим для текущего вызова хука. |
| `OPEN_RATTLE_DEFAULT_MODE` | Режим по умолчанию (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex, определяющий, какие субагенты получают инъекцию хуков. |
| `OPEN_RATTLE_GUARD` | Значение `0` отключает проверки `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Значение `0` отключает проверки `ensures` в `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Значение `1` включает явный обход оператором. |
| `OPEN_RATTLE_STATE_DIR` | Переопределяет каталог состояния режима сессии и circuit breaker. |
| `OPEN_RATTLE_BIN_DIR` | Переопределяет каталог установки CLI. |
| `OPEN_RATTLE_QUIET_STARTUP` | Подавляет уведомления при запуске. |
| `OPEN_RATTLE_HIDE_STATUS` | Скрывает необязательный значок `[RATTLE:*]` в Claude Code (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Документация:** [Руководство по установке](../INSTALL.md) · [Оценки](../evals/README.md) · [Портируемость между агентами](../docs/agent-portability.md) · [Примеры](../examples/README.md) · [Модель угроз](../docs/threat-model.md) · [Журнал изменений](../CHANGELOG.md) · [Участие в разработке](../.github/CONTRIBUTING.md) · [Безопасность](../.github/SECURITY.md)

**Лицензия:** Apache-2.0 — см. [LICENSE](../LICENSE) и [Кодекс поведения](../.github/CODE_OF_CONDUCT.md).
<sub>Вдохновлено проектом <a href="https://github.com/anthropics/rattle">Rattle от Anthropic</a>. Независимый проект с открытым исходным кодом; не аффилирован с Anthropic, не спонсируется и не поддерживается ею.</sub>
