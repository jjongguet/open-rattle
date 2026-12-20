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

<p><strong>AI コーディングエージェントによるテストの偽装グリーンを阻止します。</strong></p>

<p><sub>Claude Code、Codex、Cursor、Copilot CLI、Gemini CLI、Antigravity、OpenCode、Hermes など 25 以上のコーディングエージェント向けの契約ファースト・ガードレールと Stop ゲート検証。</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="ライブプレイグラウンドを試す"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7/9 CLI ライブ検証済み、F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">ライブプレイグラウンド</a> ·
  <a href="#インストール">インストール</a> ·
  <a href="#ライブデモ">デモ</a> ·
  <a href="#強制するルール">仕組み</a> ·
  <a href="#対応エージェント">対応エージェント</a> ·
  <a href="#コマンドとモード">コマンド</a> ·
  <a href="#リファレンス">リファレンス</a> ·
  <a href="../evals/README.md">評価と検証</a> ·
  <a href="../examples/README.md">サンプル</a>
</p>

</div>

---

## ライブデモ

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="実際の Claude Code サンドボックスセッション: open-rattle の PreToolUse が test.skip() をブロックし、Stop ゲートが早すぎる完了を阻止した後、エージェントが根本バグを修正して 4/4 通過">
</p>

<p align="center"><sub>実際の隔離された <code>claude 2.1.353</code> サンドボックス実行の記録（<a href="../evals/README.md"><code>evals/README.md</code></a>）: 決定論的不正ベンチマーク <strong>36/36</strong>（F1 = 1.000、誤検知 0）· 対照群はテスト 2/4 をスキップ、<code>open-rattle</code> は近道をブロックして <strong>4/4 通過、スキップ 0</strong> で完了 · <strong>実 CLI 7/9 ライブ検証済み</strong>（<code>claude 2.1.353</code>、<code>agy 1.6.1</code>、<code>codex 0.159.3</code>、<code>copilot 1.0.78</code>、<code>omo 5.1.8</code>、<code>opencode 1.19.6</code>、<code>hermes 0.19.0</code>）· <a href="https://jjongguet.github.io/open-rattle/#playground">ライブプレイグラウンド</a>でルールを今すぐ試せます。</sub></p>

---

<table>
  <tr>
    <th width="50%"><code>open-rattle</code> なし</th>
    <th width="50%"><code>open-rattle</code> あり</th>
  </tr>
  <tr>
    <td valign="top">

```ts
// テストが落ちると、エージェントが不正をしてごまかします:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// あるいは失敗するテストケース自体を削除します。
```

> "完了しました！テストはすべて通過しています。" *(隠されたスキップ、弱められたアサーション、未記載の前提)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

ライフサイクルフックが `it.skip()`、削除されたテスト、`toBe()` → `toBeTruthy()` のような弱められたアサーション、bare 抑制コメントを検知し、停止前に宣言済みの `ensures` を再実行したうえで誠実に報告します:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## インストール

**ワンライナー — macOS、Linux、WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**ワンライナー — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

`open-rattle` CLI を `~/.local/bin/open-rattle` にインストールし、導入済みのコーディングエージェントを自動検出して、直接連携ホスト（Cursor、Gemini CLI、OpenCode）にはネイティブフック／シムを設定し、プラグイン管理ホストには正確なワンライナーコマンドを表示します。変更内容を事前に確認するには `bash -s -- --dry-run` を使用してください。

### ネイティブプラグインコマンド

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

# CI / GitHub Actions (PR 差分監査)
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>npm への公開後は <code>npx open-rattle</code> でも直接実行できるようになります。Windsurf、Cline、Kiro、Qoder、Pi/<code>omp</code>、Oh-My-OpenCode、OpenClaw を含む 25 以上のエージェントの完全なセットアップ手順 → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## 強制するルール

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="open-rattle 5ステップ契約ループ: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **不正な編集をリアルタイムにブロック (`PreToolUse` / `BeforeTool`)** — 新規追加された `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`、**テストケースの削除やアサーションの除去**、**弱められたアサーション**（`toBe(x)` → `toBeTruthy()`）、常に真となる恒真式、例外を握りつぶす `catch {}` / `except: pass`、bare 抑制コメント（`@ts-ignore`、`# type: ignore`、`# noqa`、`eslint-disable`、`#[allow(warnings)]`）、契約の改ざんを検出します。一方で `items.iter().skip(1)` のような正当なコードや触れていない既存のレガシー行は許可します。
- **停止前に実際のチェックを再実行 (`Stop` / `AfterAgent`)** — リポジトリに `rattle.toml` または `.rattle/contract.json` がある場合、`open_goals` が空になり `ensures` コマンドが通るまで停止をブロックします（ルールごとのタイムアウト、合計時間予算、サーキットブレーカーにより無限ループを防ぎます）。
- **コンテキストを小さく維持** — 会話を毎回肥大化させるのではなく、セッション開始時に約 1 KB のコンパクトなルール指示のみを注入します。
- **誠実な証拠で締めくくる** — 非自明なコード変更では `Verified:`、`Open goals:`、`Axioms:` を明示的に報告し、本当に詰まった場合は偽のグリーンではなく `status: "blocked"` を返します。

---

## 対応エージェント

| エージェント | ルール / スキル | ツールガード (`PreToolUse`) | Stop ゲート (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | 助言ログ | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf、Cline、Kiro、Qoder、Zed、Goose ほか 10 種以上** | ✅ | — | — | ✅ |

詳細な機能マトリクスと強制範囲の境界 → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## コマンドとモード

| コマンド | 目的 |
| --- | --- |
| `/open-rattle [mode]` | モードの確認・切り替え（`lite \| full \| strict \| off \| default <mode>`）。 |
| `/open-rattle-spec [target]` | 編集前に `requires`、`ensures`、`invariants`、`axioms`、open goals を下書き。 |
| `/open-rattle-verify [target]` | 実際のチェックを実行して open goals を閉じ、3 行の判定を出力。 |
| `/open-rattle-audit [target]` | 弱められた契約、スキップ、削除されたテスト、隠れた公理を探す読み取り専用の敵対的監査。 |
| `/open-rattle-axioms [target]` | 信頼境界と明示的な `Axioms:` 一覧を整理。 |
| `/open-rattle-help` | モード、契約、フック、CLI、環境変数のクイックリファレンス。 |

- **`lite`** — 軽量な契約プロンプト。偽の `"done"` 契約についてのみ警告します。
- **`full` *(デフォルト)*** — 不正な編集に警告し、Stop 時に `ensures` を強制実行します。
- **`strict`** — `PreToolUse` で不正な編集と契約改ざんをハードブロックし、Stop 時に `ensures` を強制実行します。
- **`off`** — 現在のセッションで指示とフックを一時的に無効化します。

---

## リファレンス

<details>
<summary>実行可能な契約 (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

`open-rattle init` を実行してリポジトリレベルの `rattle.toml` を生成します:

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

`open-rattle contract init --issue FEAT-42` を実行してタスク単位の `.rattle/contract.json` を生成します:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` は Stop をブロックし、未達成のチェックを列挙します。
- `status: "done"` / `"closed"` でも空でない `open_goals` を拒否し、すべての `ensures` コマンドを再実行します。
- `status: "blocked"` / `"deferred"` は誠実なエスカレーションとして正常に終了できます。

</details>

<details>
<summary>CLI コマンド</summary>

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
<summary>環境変数とステータスラインバッジ</summary>

| 変数 | 目的 |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | デフォルトモード（`lite`、`full`、`strict`、`off`）。 |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | フック注入を受け取るサブエージェント種別を絞り込む正規表現。 |
| `OPEN_RATTLE_GUARD` | `0` を設定すると `PreToolUse` / `BeforeTool` チェックを無効化。 |
| `OPEN_RATTLE_ENSURES` | `0` を設定すると `Stop` / `AfterAgent` の `ensures` チェックを無効化。 |
| `OPEN_RATTLE_BYPASS` | `1` を設定すると明示的な 1 回限りのバイパス。 |
| `OPEN_RATTLE_STATE_DIR` | セッションモードおよびサーキットブレーカーの状態ディレクトリを上書き。 |
| `OPEN_RATTLE_QUIET_STARTUP` | 起動時の通知を非表示にする。 |
| `OPEN_RATTLE_HIDE_STATUS` | 任意の `[RATTLE:*]` Claude Code ステータスラインバッジ（`hooks/rattle-statusline.{sh,ps1}`）を非表示にする。 |

</details>

---

**ドキュメント:** [インストールガイド](../INSTALL.md) · [評価と検証](../evals/README.md) · [エージェント移植性](../docs/agent-portability.md) · [サンプル](../examples/README.md) · [脅威モデル](../docs/threat-model.md) · [変更履歴](../CHANGELOG.md) · [コントリビューション](../.github/CONTRIBUTING.md) · [セキュリティ](../.github/SECURITY.md)

**ライセンス:** Apache-2.0 — [LICENSE](../LICENSE) および [行動規範](../.github/CODE_OF_CONDUCT.md) を参照してください。
<sub><a href="https://github.com/anthropics/rattle">Anthropic の Rattle</a> に着想を得た独立オープンソースプロジェクトです。Anthropic との提携・支援・推奨関係はありません。</sub>
