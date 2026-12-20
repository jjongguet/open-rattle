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

<p><strong>阻止你的 AI 编程智能体伪造通过的测试。</strong></p>

<p><sub>面向 Claude Code、Codex、Cursor、Copilot CLI、Gemini CLI、Antigravity、OpenCode、Hermes 等 25+ 款编程智能体的契约优先护栏与 Stop 门禁验证。</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="体验在线演练场"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7/9 CLI 实测验证通过，F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">在线演练场</a> ·
  <a href="#安装">安装</a> ·
  <a href="#实况演示">演示</a> ·
  <a href="#强制执行的规则">工作原理</a> ·
  <a href="#支持的智能体">支持的智能体</a> ·
  <a href="#命令与模式">命令</a> ·
  <a href="#参考">参考</a> ·
  <a href="../evals/README.md">评测与验证</a> ·
  <a href="../examples/README.md">示例</a>
</p>

</div>

---

## 实况演示

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="真实 Claude Code 沙箱会话：open-rattle 的 PreToolUse 拦截 test.skip()，Stop 门禁阻止过早结束，智能体修复根本缺陷并通过 4/4">
</p>

<p align="center"><sub>录制自真实隔离的 <code>claude 2.1.353</code> 沙箱运行（<a href="../evals/README.md"><code>evals/README.md</code></a>）：确定性作弊基准 <strong>36/36</strong>（F1 = 1.000，误报 0）· 对照组跳过了 2/4 个测试，<code>open-rattle</code> 拦截捷径并以 <strong>4/4 通过、0 跳过</strong> 完成 · <strong>7/9 真实 CLI 实测验证通过</strong>（<code>claude 2.1.353</code>、<code>agy 1.6.1</code>、<code>codex 0.159.3</code>、<code>copilot 1.0.78</code>、<code>omo 5.1.8</code>、<code>opencode 1.19.6</code>、<code>hermes 0.19.0</code>）· 可在<a href="https://jjongguet.github.io/open-rattle/#playground">在线演练场</a>立即体验规则。</sub></p>

---

<table>
  <tr>
    <th width="50%">未使用 <code>open-rattle</code></th>
    <th width="50%">使用 <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// 智能体遇到失败测试时开始作弊：
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// 或者直接删掉失败的测试用例。
```

> “全部完成！测试通过。” *(隐藏的跳过、被弱化的断言、未说明的假设)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

生命周期钩子会捕获 `it.skip()`、被删除的测试、从 `toBe()` 弱化为 `toBeTruthy()` 的断言以及裸抑制注释，在智能体停止前重新运行声明的 `ensures`，并如实汇报：

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## 安装

**一行命令 — macOS、Linux、WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**一行命令 — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

该脚本会将 `open-rattle` CLI 安装到 `~/.local/bin/open-rattle`，自动检测已安装的编程智能体，为直接接入宿主（Cursor、Gemini CLI、OpenCode）配置原生钩子/垫片，并打印插件管理宿主的精确一行安装命令。可先通过 `bash -s -- --dry-run` 预览变更。

### 原生插件命令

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

# CI / GitHub Actions (PR diff 审计)
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>发布到 npm 后，CLI 也将支持通过 <code>npx open-rattle</code> 直接运行。Windsurf、Cline、Kiro、Qoder、Pi/<code>omp</code>、Oh-My-OpenCode、OpenClaw 等 25+ 款智能体的完整安装指南 → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## 强制执行的规则

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="open-rattle 5 步契约闭环: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **实时拦截作弊编辑 (`PreToolUse` / `BeforeTool`)** — 捕获新增的 `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`、**被删除的测试用例与移除的断言**、**被弱化的断言**（`toBe(x)` → `toBeTruthy()`）、恒真断言、吞掉异常的 `catch {}` / `except: pass`、裸抑制注释（`@ts-ignore`、`# type: ignore`、`# noqa`、`eslint-disable`、`#[allow(warnings)]`）以及契约篡改；同时放行 `items.iter().skip(1)` 等正常代码以及未触碰的旧代码行。
- **停止前重新运行真实检查 (`Stop` / `AfterAgent`)** — 当仓库声明了 `rattle.toml` 或 `.rattle/contract.json` 时，停止操作会被拦截，直到 `open_goals` 为空且所有 `ensures` 命令通过（配备单条规则超时、总时间预算和熔断器，避免会话无限循环）。
- **保持上下文精简** — 在会话启动时仅注入约 1 KB 的紧凑规则指令，不会让每次对话变得臃肿。
- **以诚实证据收尾** — 非平凡的代码变更会显式报告 `Verified:`、`Open goals:` 和 `Axioms:`，真正受阻时使用 `status: "blocked"` 而不是伪造通过。

---

## 支持的智能体

| 智能体 | 规则 / 技能 | 工具护栏 (`PreToolUse`) | Stop 门禁 (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | 提示日志 | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf、Cline、Kiro、Qoder、Zed、Goose 等 10+ 款** | ✅ | — | — | ✅ |

详细能力矩阵与真实强制边界 → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## 命令与模式

| 命令 | 用途 |
| --- | --- |
| `/open-rattle [mode]` | 查看或切换模式（`lite \| full \| strict \| off \| default <mode>`）。 |
| `/open-rattle-spec [target]` | 在编辑前起草 `requires`、`ensures`、`invariants`、`axioms` 与 open goals。 |
| `/open-rattle-verify [target]` | 运行真实检查以关闭 open goals，并输出 3 行结论。 |
| `/open-rattle-audit [target]` | 只读对抗式审计，排查被弱化的契约、跳过、被删除的测试以及隐藏公理。 |
| `/open-rattle-axioms [target]` | 梳理信任边界与显式 `Axioms:` 列表。 |
| `/open-rattle-help` | 模式、契约、钩子、CLI 与环境变量快速参考。 |

- **`lite`** — 轻量级契约提示；仅对虚假的 `"done"` 契约发出警告。
- **`full` *(默认)*** — 对作弊编辑发出警告；在 Stop 时强制执行 `ensures`。
- **`strict`** — 在 `PreToolUse` 中硬拦截作弊编辑与契约篡改；在 Stop 时强制执行 `ensures`。
- **`off`** — 在当前会话中临时禁用指令与钩子。

---

## 参考

<details>
<summary>可执行契约 (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

运行 `open-rattle init` 生成仓库级 `rattle.toml`：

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

- `status: "open"` 会拦截 Stop 并列出未满足的检查项。
- `status: "done"` / `"closed"` 仍会拒绝非空的 `open_goals`，并重新运行所有 `ensures` 命令。
- `status: "blocked"` / `"deferred"` 允许如实上报的阻塞正常退出。

</details>

<details>
<summary>CLI 命令</summary>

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
<summary>环境变量与状态栏徽章</summary>

| 变量 | 用途 |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | 默认模式（`lite`、`full`、`strict`、`off`）。 |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | 过滤哪些子智能体类型接收钩子注入的正则表达式。 |
| `OPEN_RATTLE_GUARD` | 设为 `0` 以禁用 `PreToolUse` / `BeforeTool` 检查。 |
| `OPEN_RATTLE_ENSURES` | 设为 `0` 以禁用 `Stop` / `AfterAgent` 的 `ensures` 检查。 |
| `OPEN_RATTLE_BYPASS` | 设为 `1` 以进行显式的一次性绕过。 |
| `OPEN_RATTLE_STATE_DIR` | 覆盖会话模式与熔断器状态目录。 |
| `OPEN_RATTLE_QUIET_STARTUP` | 静默启动提示。 |
| `OPEN_RATTLE_HIDE_STATUS` | 隐藏可选的 `[RATTLE:*]` Claude Code 状态栏徽章（`hooks/rattle-statusline.{sh,ps1}`）。 |

</details>

---

**文档：** [安装指南](../INSTALL.md) · [评测与验证](../evals/README.md) · [智能体可移植性](../docs/agent-portability.md) · [示例](../examples/README.md) · [威胁模型](../docs/threat-model.md) · [更新日志](../CHANGELOG.md) · [贡献指南](../.github/CONTRIBUTING.md) · [安全策略](../.github/SECURITY.md)

**许可证：** Apache-2.0 — 参见 [LICENSE](../LICENSE) 与 [行为准则](../.github/CODE_OF_CONDUCT.md)。
<sub>受 <a href="https://github.com/anthropics/rattle">Anthropic 的 Rattle</a> 启发。独立开源项目；与 Anthropic 无隶属、赞助或背书关系。</sub>
