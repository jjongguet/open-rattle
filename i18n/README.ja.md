<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <strong>日本語</strong> |
  <a href="./README.zh-CN.md">简体中文</a> |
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

<p><strong>AI コーディングエージェント向けの契約ファースト検証フック。</strong></p>

<p><sub><a href="https://github.com/anthropics/rattle">Anthropic の Rattle</a> に着想を得ています。依存型証明支援系・コンパイラ研究プレビューである <code>anthropics/rattle</code> とは異なり、<code>open-rattle</code> は日常的なコーディングエージェント向けの軽量・npm 依存ゼロのフック／CLI プラグインです。<strong>形式証明チェッカーではなく、サンドボックスでもありません。</strong></sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="ライブプレイグラウンドを試す"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">ライブプレイグラウンド</a> ·
  <a href="#強制すること-vs-しないこと">境界</a> ·
  <a href="#デモ">デモ</a> ·
  <a href="#インストール">インストール</a> ·
  <a href="#対応エージェント">対応エージェント</a> ·
  <a href="#コマンドとモード">コマンド</a> ·
  <a href="#リファレンス">リファレンス</a> ·
  <a href="../evals/README.md">評価</a> ·
  <a href="../examples/README.md">サンプル</a>
</p>

</div>

---

## 強制すること vs. しないこと

| 強制すること | しないこと |
| --- | --- |
| 実際のテストランナー出力（`node:test`/TAP、Jest/Vitest、`pytest`、`cargo test`、`go test`）を解析し、終了コードが `0` でも `skipped > 0` または `todo > 0` なら失敗させる（任意の `.rattle/baseline.json` 回帰チェック含む）。 | プログラム正当性の数学的・形式的証明。 |
| `Stop` および `audit` における `immutable_tests` / `immutable_paths` と削除されたテストファイルの git diff ゲート。 | OS サンドボックス化やシステムコール／ネットワークの遮断。 |
| 未達成の `checks` や空でない `open_goals` がある場合に `status: "done"` / `"closed"` をブロックし、`rattle.toml` / `.rattle/contract.json` の改ざんを検査。 | あらゆる意味的バグやハードコードされた戻り値の検出。 |
| ベストエフォートの `PreToolUse` 不正防止ガード（デフォルトの `full` は**警告**、`strict` は**ハードブロック**）。 | 権限を持つシェルユーザーによるバイパス環境変数の設定防止（`status: "blocked"` は協調的エスケープハッチ、`Stop` サーキットブレーカーは連続 3 回ブロック後にフェイルオープン）。 |

---

## デモ

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="隔離された Claude Code サンドボックスセッション: open-rattle の PreToolUse が test.skip() をブロックし、Stop ゲートが早すぎる完了を阻止した後、エージェントがバグを修正して 4/4 通過">
</p>

<p align="center"><sub>隔離された Claude Code サンドボックスセッションの記録（詳細は <a href="../evals/README.md"><code>evals/README.md</code></a>）: <code>strict</code> モードの <code>PreToolUse</code> が <code>test.skip()</code> をブロックし、<code>Stop</code> ゲートはユニットテストが 4/4 通過・スキップ 0 になるまで早すぎる完了を阻止しました。<a href="https://jjongguet.github.io/open-rattle/#playground">ライブプレイグラウンド</a>でスニペットを試せます。</sub></p>

---

<table>
  <tr>
    <th width="50%">ガードレールなし</th>
    <th width="50%"><code>open-rattle</code> あり</th>
  </tr>
  <tr>
    <td valign="top">

```ts
// テストが落ちると、エージェントがスキップや弱体化を行う:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// あるいは失敗するテストファイル自体を削除する。
```

> "完了しました！テストはすべて通過しています。" *(隠されたスキップ、弱められたアサーション、未記載の前提)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` がよくある近道編集を警告・ブロックし、`Stop` / `audit` が実テスト出力のスキップ／回帰と `immutable_tests` を検査したうえで次を報告します:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## インストール

**macOS、Linux、WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

`open-rattle` CLI を `~/.local/bin/open-rattle` にインストールし、導入済みエージェントを検出し、直接連携ホスト（Cursor、Gemini CLI、OpenCode）のフック／シムを接続し、プラグイン管理ホスト用のコマンドを表示します。事前確認には `bash -s -- --dry-run` を使用してください。

### ネイティブプラグイン・ホストコマンド

```bash
# Claude Code (セッション内)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI & Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — ローカルディレクトリからインストール
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (CLI インストール後)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (PR 差分監査 — 追加依存ゼロ)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>まだ npm には公開されていません — 上記のインストーラー、マーケットプレイス、または <code>git clone</code> コマンドをご利用ください。全ホストのセットアップ手順 → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## 仕組み

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="open-rattle 5ステップ契約ループ: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **ベストエフォート `PreToolUse` / `BeforeTool` 不正防止ガード** — 新規の `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`、削除されたテストやアサーション、弱められたアサーション（`toBe(x)` → `toBeTruthy()`）、恒真式、`catch {}` / `except: pass`、bare 抑制コメント（`@ts-ignore`、`@ts-nocheck`、bare `# type: ignore`、bare `# noqa`、bare `eslint-disable`、`#[allow(warnings)]`）、明示的な相対モジュールモック（`jest.mock`/`vi.mock`/`mock.module`）、契約改ざんを検出します。`items.iter().skip(1)` や未編集のレガシー行は許可します。デフォルトの `full` は**警告**、`strict` は**ハードブロック**します。
- **ランタイム真実チェックと `Stop` 検証ゲート** — `rattle.toml` または `.rattle/contract.json` がある場合、`open_goals` が空になり、`immutable_tests` / `immutable_paths` の git diff がクリーンで、`ensures` コマンドが予期せぬ `skipped` / `todo` なしで通過するまで（任意の `.rattle/baseline.json` 回帰チェック含む）停止をブロックします。ルール別タイムアウト、全体予算（デフォルト `20s`）、3 回ブロックのサーキットブレーカーにより無限ループを防ぎます。
- **コンパクトなコンテキスト** — 会話を肥大化させず、セッション開始時に約 1 KB の指示のみを注入します。
- **誠実な判定フォーマット** — 非自明な変更では `Verified:`、`Open goals:`、`Axioms:` を報告し、本当のブロッカーには `status: "blocked"` または `"deferred"` を使用します。

---

## 対応エージェント

機能ティアは、実環境でのライブ検証済みか、配線済みか、ルールのみかを明確に分けて示します。

### Tier 1 — ライブ検証済みライフサイクルフック (7)

| エージェント | ツールガード | Stop / 検証ゲート | 備考 |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | プラグイン + 任意の `[RATTLE:*]` ステータスラインバッジ（`hooks/rattle-statusline.{sh,ps1}`）。 |
| **OpenAI Codex** | `PreToolUse` | `Stop` | `Write` / `Edit` / `apply_patch` 対応。 |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | ルート `hooks.json` + `rules/AGENTS.md`。 |
| **OpenCode** | `tool.execute.before` | **Advisory** | 非ブロッキングの `session.idle` 助言ログ。`open-rattle install opencode` でシムを導入。 |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | 純粋 Python 標準ライブラリのガードと停止ゲート（Node.js 不要）。 |
| **GitHub Copilot CLI** | `preToolUse` | — | PreToolUse のみ。Stop フックなし。 |
| **Pi / OmO 5.1** | `tool_call` | — | 手動 `/open-rattle-check`。自動 Stop フックなし。 |

### Tier 2 — フックアダプター配線済み・認証制限またはライブ未検証 (3)

| エージェント | フックアダプター | 状態 |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | 配線済み。ローカルサンドボックスでは認証が必要。 |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | 配線済み。ローカルサンドボックスでは認証が必要。 |
| **Qoder** | `UserPromptSubmit`, サブエージェント注入 (`hooks/qoder-hooks.json`) | 配線済み。ライブ未検証。 |

### Tier 3 — ポータブルなルール / スキル / メタデータのみ

ランタイムフックはありません。ローカルや CI で `open-rattle audit` / `open-rattle check` を組み合わせてください: **Windsurf**、**Cline**、**Kiro**、**Zed**、**Goose**、**Devin**、**Grok Build**、**Kimi**、**Muse**、**Kilo**、**Qwen**、**OpenClaw**、**GitHub Copilot Chat**、**CodeBuddy**、**CodeWhale**、**Junie**、**Amp**、**Jules**、**Factory Droid**、**Command Code**、**Freebuff CLI**、**DeepSeek Harness (`dsh`)**。

詳細マトリクスと強制境界 → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## コマンドとモード

| コマンド | 目的 |
| --- | --- |
| `/open-rattle [mode]` | モードの確認・切り替え（`lite \| full \| strict \| off \| status \| default <mode>`）。 |
| `/open-rattle-spec [target]` | 編集前に `requires`、`ensures`、`invariants`、`axioms`、open goals を下書き。 |
| `/open-rattle-verify [target]` | 実際のチェックを実行して open goals を閉じ、3 行の判定を出力。 |
| `/open-rattle-audit [target]` | 弱められた契約、スキップ、削除されたテスト、隠れた公理を探す読み取り専用の敵対的監査。 |
| `/open-rattle-axioms [target]` | 信頼境界と明示的な `Axioms:` 一覧を整理。 |
| `/open-rattle-help` | モード、契約、フック、CLI、環境変数のクイックリファレンス。 |

- **`lite`** — 軽量な契約プロンプト。契約整合性の問題が検出された場合に警告します。
- **`full` *(デフォルト)*** — 不正編集に警告し、Stop 時に `ensures` とテスト真実チェックを強制します。
- **`strict`** — `PreToolUse` で不正編集と契約改ざんをハードブロックし、Stop 時に `ensures` とテスト真実チェックを強制します。
- **`off`** — 現在のセッションで指示とフックを一時的に無効化します。

---

## リファレンス

<details>
<summary>実行可能な契約 (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

`open-rattle init` でリポジトリレベルの `rattle.toml` を生成します:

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

`open-rattle contract init --issue FEAT-42` でタスク単位の `.rattle/contract.json` を生成します:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` は Stop をブロックし、未達成チェックを列挙します。
- `status: "done"` / `"closed"` でも空でない `open_goals` を拒否し、git diff チェック（`immutable_tests` / `immutable_paths`）とすべての `ensures` コマンド（テスト出力真実解析と任意の `.rattle/baseline.json` 回帰チェック含む）を再実行します。
- `status: "blocked"` / `"deferred"` は誠実なエスカレーションとして協調的に終了できます。

</details>

<details>
<summary>CLI コマンド</summary>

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
<summary>環境変数とステータスラインバッジ</summary>

| 変数 | 目的 |
| --- | --- |
| `OPEN_RATTLE_MODE` | 現在のフック呼び出しのモードを上書き。 |
| `OPEN_RATTLE_DEFAULT_MODE` | デフォルトモード（`lite`、`full`、`strict`、`off`）。 |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | フック注入を受け取るサブエージェント種別のフィルタ正規表現。 |
| `OPEN_RATTLE_GUARD` | `0` を設定すると `PreToolUse` / `BeforeTool` チェックを無効化。 |
| `OPEN_RATTLE_ENSURES` | `0` を設定すると `Stop` / `AfterAgent` の `ensures` チェックを無効化。 |
| `OPEN_RATTLE_BYPASS` | `1` を設定すると明示的な運用者バイパス。 |
| `OPEN_RATTLE_STATE_DIR` | セッションモードとサーキットブレーカーの状態ディレクトリを上書き。 |
| `OPEN_RATTLE_BIN_DIR` | インストーラーが使用する CLI インストール先を上書き。 |
| `OPEN_RATTLE_QUIET_STARTUP` | 起動時の通知を非表示。 |
| `OPEN_RATTLE_HIDE_STATUS` | 任意の `[RATTLE:*]` Claude Code ステータスラインバッジ（`hooks/rattle-statusline.{sh,ps1}`）を非表示。 |

</details>

---

**ドキュメント:** [インストールガイド](../INSTALL.md) · [評価](../evals/README.md) · [エージェント移植性](../docs/agent-portability.md) · [サンプル](../examples/README.md) · [脅威モデル](../docs/threat-model.md) · [変更履歴](../CHANGELOG.md) · [コントリビューション](../.github/CONTRIBUTING.md) · [セキュリティ](../.github/SECURITY.md)

**ライセンス:** Apache-2.0 — [LICENSE](../LICENSE) および [行動規範](../.github/CODE_OF_CONDUCT.md) を参照してください。
<sub><a href="https://github.com/anthropics/rattle">Anthropic の Rattle</a> に着想を得た独立オープンソースプロジェクトです。Anthropic との提携・支援・推奨関係はありません。</sub>
