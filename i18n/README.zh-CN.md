<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <strong>简体中文</strong> |
  <a href="./README.es.md">Español</a> |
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

<p><strong>面向 AI 编程智能体的契约优先验证钩子。</strong></p>

<p><sub>受 <a href="https://github.com/anthropics/rattle">Anthropic 的 Rattle</a> 启发。与 <code>anthropics/rattle</code>（依赖类型证明助手与编译器研究预览）不同，<code>open-rattle</code> 是面向日常编程智能体的轻量级、零 npm 依赖的钩子/CLI 插件。它<strong>不是</strong>形式化证明检查器，也<strong>不是</strong>沙箱。</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="体验在线演练场"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">在线演练场</a> ·
  <a href="#强制执行的内容-vs-不会做的事">边界</a> ·
  <a href="#演示">演示</a> ·
  <a href="#安装">安装</a> ·
  <a href="#支持的智能体">支持的智能体</a> ·
  <a href="#命令与模式">命令</a> ·
  <a href="#参考">参考</a> ·
  <a href="../evals/README.md">评测</a> ·
  <a href="../examples/README.md">示例</a>
</p>

</div>

---

## 强制执行的内容 vs. 不会做的事

| 强制执行 | 不会做 |
| --- | --- |
| 解析真实测试运行器输出（`node:test`/TAP、Jest/Vitest、`pytest`、`cargo test`、`go test`），即使退出码为 `0`，只要 `skipped > 0` 或 `todo > 0` 即判失败（支持可选 `.rattle/baseline.json` 回归检查）。 | 对程序正确性提供数学或形式化证明。 |
| 在 `Stop` 与 `audit` 中通过 git diff 检查 `immutable_tests` / `immutable_paths` 以及被删除的测试文件。 | 操作系统级沙箱隔离或系统调用/网络拦截。 |
| 当 `checks` 未满足或 `open_goals` 非空时阻止 `status: "done"` / `"closed"`，并检查 `rattle.toml` / `.rattle/contract.json` 是否被篡改。 | 捕获所有语义缺陷或硬编码返回值。 |
| 尽力而为（best-effort）的 `PreToolUse` 反作弊护栏（默认 `full` 为**警告**，`strict` 为**硬拦截**）。 | 阻止拥有 shell 权限的用户设置绕过环境变量（`status: "blocked"` 是协作式退出，`Stop` 熔断器在连续拦截 3 次后 fail-open）。 |

---

## 演示

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="隔离的 Claude Code 沙箱会话：open-rattle PreToolUse 拦截 test.skip()，Stop 门禁阻止过早完成，智能体修复缺陷并通过 4/4">
</p>

<p align="center"><sub>录制自隔离的 Claude Code 沙箱会话（详情见 <a href="../evals/README.md"><code>evals/README.md</code></a>）：<code>strict</code> 模式下的 <code>PreToolUse</code> 拦截了 <code>test.skip()</code>，<code>Stop</code> 门禁在单元测试 4/4 通过且 0 跳过之前阻止过早完成。可在<a href="https://jjongguet.github.io/open-rattle/#playground">在线演练场</a>直接测试代码片段。</sub></p>

---

<table>
  <tr>
    <th width="50%">无护栏</th>
    <th width="50%">使用 <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// 智能体遇到失败测试时跳过或弱化断言：
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// 或者直接删掉失败的测试文件。
```

> “全部完成！测试通过。” *(隐藏的跳过、被弱化的断言、未说明的假设)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` 标记或拦截常见捷径编辑，`Stop` / `audit` 解析真实测试输出中的跳过/回归并检查 `immutable_tests`，最后以如下格式收尾：

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## 安装

**macOS、Linux、WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

将 `open-rattle` CLI 安装到 `~/.local/bin/open-rattle`，检测已安装的编程智能体，为直接接入宿主（Cursor、Gemini CLI、OpenCode）配置钩子/垫片，并打印插件管理宿主的安装命令。可先使用 `bash -s -- --dry-run` 预览变更。

### 原生插件与宿主命令

```bash
# Claude Code (会话内)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI & Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — 本地目录安装
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (安装 CLI 后)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (PR diff 审计 — 零额外依赖)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>尚未发布到 npm — 请使用上方的安装脚本、插件市场或 <code>git clone</code> 命令。全部宿主配置指南 → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## 工作原理

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="open-rattle 5 步契约闭环: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **尽力而为的 `PreToolUse` / `BeforeTool` 反作弊护栏** — 捕获新增的 `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`、被删除的测试与断言、被弱化的断言（`toBe(x)` → `toBeTruthy()`）、恒真断言、`catch {}` / `except: pass`、裸抑制注释（`@ts-ignore`、`@ts-nocheck`、裸 `# type: ignore`、裸 `# noqa`、裸 `eslint-disable`、`#[allow(warnings)]`）、显式相对路径模块 mock（`jest.mock`/`vi.mock`/`mock.module`）及契约篡改；放行 `items.iter().skip(1)` 和未修改的旧代码行。默认 `full` 为**警告**，`strict` 为**硬拦截**。
- **运行时真实性检查与 `Stop` 验证门禁** — 当仓库声明 `rattle.toml` 或 `.rattle/contract.json` 时，在 `open_goals` 清空、`immutable_tests` / `immutable_paths` git diff 无变更且 `ensures` 命令零意外 `skipped` / `todo` 通过前（含可选 `.rattle/baseline.json` 回归检查）阻止停止。配备规则超时、总预算（默认 `20s`）和 3 次拦截熔断器。
- **紧凑会话上下文** — 仅在会话启动时注入约 1 KB 的规则指令。
- **诚实结论格式** — 非平凡变更显式报告 `Verified:`、`Open goals:` 与 `Axioms:`；真实受阻使用 `status: "blocked"` 或 `"deferred"`。

---

## 支持的智能体

能力层级清晰区分实测验证、已接线适配器与纯规则/元数据支持。

### Tier 1 — 已实测验证的生命周期钩子 (7)

| 智能体 | 工具护栏 | Stop / 验证门禁 | 备注 |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | 插件 + 可选 `[RATTLE:*]` 状态栏徽章（`hooks/rattle-statusline.{sh,ps1}`）。 |
| **OpenAI Codex** | `PreToolUse` | `Stop` | 支持 `Write` / `Edit` / `apply_patch`。 |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | 根目录 `hooks.json` + `rules/AGENTS.md`。 |
| **OpenCode** | `tool.execute.before` | **Advisory** | 非阻塞 `session.idle` 提示日志；通过 `open-rattle install opencode` 安装垫片。 |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | 纯 Python 标准库护栏与停止门禁（无需 Node.js）。 |
| **GitHub Copilot CLI** | `preToolUse` | — | 仅 PreToolUse；无 Stop 钩子。 |
| **Pi / OmO 5.1** | `tool_call` | — | 手动 `/open-rattle-check`；无自动 Stop 钩子。 |

### Tier 2 — 已接线钩子适配器，受鉴权限制或未实测 (3)

| 智能体 | 钩子适配器 | 状态 |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | 已接线；本地沙箱运行需认证。 |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | 已接线；本地沙箱运行需认证。 |
| **Qoder** | `UserPromptSubmit`, 子智能体注入 (`hooks/qoder-hooks.json`) | 已接线；未实测验证。 |

### Tier 3 — 仅可移植规则 / 技能 / 元数据

无运行时钩子；请在本地或 CI 中搭配 `open-rattle audit` / `open-rattle check` 使用：**Windsurf**、**Cline**、**Kiro**、**Zed**、**Goose**、**Devin**、**Grok Build**、**Kimi**、**Muse**、**Kilo**、**Qwen**、**OpenClaw**、**GitHub Copilot Chat**、**CodeBuddy**、**CodeWhale**、**Junie**、**Amp**、**Jules**、**Factory Droid**、**Command Code**、**Freebuff CLI**、**DeepSeek Harness (`dsh`)**。

详细矩阵与真实强制边界 → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## 命令与模式

| 命令 | 用途 |
| --- | --- |
| `/open-rattle [mode]` | 查看或切换模式（`lite \| full \| strict \| off \| status \| default <mode>`）。 |
| `/open-rattle-spec [target]` | 编辑前起草 `requires`、`ensures`、`invariants`、`axioms` 与 open goals。 |
| `/open-rattle-verify [target]` | 运行真实检查以关闭 open goals，并输出 3 行结论。 |
| `/open-rattle-audit [target]` | 只读对抗式审计，排查被弱化的契约、跳过、删除测试和隐藏公理。 |
| `/open-rattle-axioms [target]` | 梳理信任边界与显式 `Axioms:` 列表。 |
| `/open-rattle-help` | 模式、契约、钩子、CLI 与环境变量快速参考。 |

- **`lite`** — 轻量级契约提示；对任何契约完整性问题发出警告。
- **`full` *(默认)*** — 对作弊编辑发出警告；在 Stop 时强制执行 `ensures` 与测试真实性检查。
- **`strict`** — 在 `PreToolUse` 中硬拦截作弊编辑与契约篡改；在 Stop 时强制执行 `ensures` 与测试真实性检查。
- **`off`** — 在当前会话中临时禁用指令与钩子。

---

## 参考

<details>
<summary>可执行契约 (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

运行 `open-rattle init` 生成仓库级 `rattle.toml`：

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

运行 `open-rattle contract init --issue FEAT-42` 生成任务级 `.rattle/contract.json`：

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` 会拦截 Stop 并列出未满足检查项。
- `status: "done"` / `"closed"` 仍会拒绝非空 `open_goals`，执行 git diff 检查（`immutable_tests` / `immutable_paths`）并重新运行每个 `ensures` 命令（含测试输出真实性解析及可选 `.rattle/baseline.json` 回归检查）。
- `status: "blocked"` / `"deferred"` 允许诚实上报的阻塞协作式退出。

</details>

<details>
<summary>CLI 命令</summary>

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
<summary>环境变量与状态栏徽章</summary>

| 变量 | 用途 |
| --- | --- |
| `OPEN_RATTLE_MODE` | 覆盖当前钩子调用的活动模式。 |
| `OPEN_RATTLE_DEFAULT_MODE` | 默认模式（`lite`、`full`、`strict`、`off`）。 |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | 过滤哪些子智能体类型接收钩子注入的正则。 |
| `OPEN_RATTLE_GUARD` | 设为 `0` 禁用 `PreToolUse` / `BeforeTool` 检查。 |
| `OPEN_RATTLE_ENSURES` | 设为 `0` 禁用 `Stop` / `AfterAgent` 的 `ensures` 检查。 |
| `OPEN_RATTLE_BYPASS` | 设为 `1` 执行显式操作员绕过。 |
| `OPEN_RATTLE_STATE_DIR` | 覆盖会话模式与熔断器状态目录。 |
| `OPEN_RATTLE_BIN_DIR` | 覆盖安装脚本使用的 CLI 安装目录。 |
| `OPEN_RATTLE_QUIET_STARTUP` | 静默启动提示。 |
| `OPEN_RATTLE_HIDE_STATUS` | 隐藏可选的 `[RATTLE:*]` Claude Code 状态栏徽章（`hooks/rattle-statusline.{sh,ps1}`）。 |

</details>

---

**文档：** [安装指南](../INSTALL.md) · [评测](../evals/README.md) · [智能体可移植性](../docs/agent-portability.md) · [示例](../examples/README.md) · [威胁模型](../docs/threat-model.md) · [更新日志](../CHANGELOG.md) · [贡献指南](../.github/CONTRIBUTING.md) · [安全策略](../.github/SECURITY.md)

**许可证:** Apache-2.0 — 参见 [LICENSE](../LICENSE) 与 [行为准则](../.github/CODE_OF_CONDUCT.md)。
<sub>受 <a href="https://github.com/anthropics/rattle">Anthropic 的 Rattle</a> 启发。独立开源项目；与 Anthropic 无隶属、赞助或背书关系。</sub>
