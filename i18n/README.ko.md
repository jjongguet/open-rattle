<p align="center">
  <a href="../README.md">English</a> |
  <strong>한국어</strong> |
  <a href="./README.ja.md">日本語</a> |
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

<p><strong>AI 코딩 에이전트가 테스트 통과를 속이지 못하게 막으세요.</strong></p>

<p><sub>Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes 등 25개 이상의 코딩 에이전트를 위한 계약 우선 가드레일과 Stop 게이트 검증.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="라이브 플레이그라운드 실행"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7/9 CLI 라이브 검증 완료, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">라이브 플레이그라운드</a> ·
  <a href="#설치">설치</a> ·
  <a href="#라이브-데모">데모</a> ·
  <a href="#강제하는-원칙">동작 방식</a> ·
  <a href="#지원-에이전트">지원 에이전트</a> ·
  <a href="#커맨드-및-모드">커맨드</a> ·
  <a href="#레퍼런스">레퍼런스</a> ·
  <a href="../evals/README.md">평가 및 검증</a> ·
  <a href="../examples/README.md">예제</a>
</p>

</div>

---

## 라이브 데모

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="실제 Claude Code 샌드박스 세션: open-rattle PreToolUse가 test.skip()을 차단하고, Stop 게이트가 성급한 완료를 막은 뒤 에이전트가 근본 버그를 수정해 4/4 통과">
</p>

<p align="center"><sub>실제 격리된 <code>claude 2.1.353</code> 샌드박스 실행 캡처 (<a href="../evals/README.md"><code>evals/README.md</code></a>): 결정론적 치팅 벤치마크 <strong>36/36</strong> (F1 = 1.000, 오탐 0) · 대조군은 테스트 2/4를 스킵, <code>open-rattle</code>은 편법을 차단하고 <strong>4/4 통과, 스킵 0</strong>으로 마감했습니다 · <strong>실제 CLI 7/9 라이브 검증 완료</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · <a href="https://jjongguet.github.io/open-rattle/#playground">라이브 플레이그라운드</a>에서 규칙을 바로 시험해 보세요.</sub></p>

---

<table>
  <tr>
    <th width="50%"><code>open-rattle</code> 미적용</th>
    <th width="50%"><code>open-rattle</code> 적용</th>
  </tr>
  <tr>
    <td valign="top">

```ts
// 테스트가 실패하자 에이전트가 속임수를 씁니다:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// 또는 실패하는 테스트 케이스 자체를 삭제합니다.
```

> "모두 완료했습니다! 테스트가 통과합니다." *(숨겨진 스킵, 약화된 단언, 언급되지 않은 가정)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

라이프사이클 훅이 `it.skip()`, 삭제된 테스트, `toBe()` → `toBeTruthy()` 같은 약화된 단언, bare 억제 주석을 잡아내고, 종료 전에 선언된 `ensures`를 재실행한 뒤 정직하게 보고합니다:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## 설치

**한 줄 설치 — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**한 줄 설치 — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

이 스크립트는 `~/.local/bin/open-rattle`에 `open-rattle` CLI를 설치하고, 설치된 코딩 에이전트를 자동 탐지하며, 직접 연동 호스트(Cursor, Gemini CLI, OpenCode)에는 네이티브 훅/심(shim)을 연결하고 플러그인 관리 호스트에는 정확한 한 줄 설치 명령어를 출력합니다. `bash -s -- --dry-run`으로 변경 사항을 먼저 미리 볼 수 있습니다.

### 네이티브 플러그인 명령어

```bash
# Claude Code (세션 내부)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI & Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — 로컬 디렉터리 설치
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (CLI 설치 후)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (PR diff 감사)
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>npm 배포 후에는 <code>npx open-rattle</code>로도 바로 실행할 수 있습니다. Windsurf, Cline, Kiro, Qoder, Pi/<code>omp</code>, Oh-My-OpenCode, OpenClaw 등 25개 이상 에이전트의 전체 설치 안내 → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## 강제하는 원칙

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="open-rattle 5단계 계약 루프: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **치팅 편집 실시간 차단 (`PreToolUse` / `BeforeTool`)** — 새로 추가된 `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`, **삭제된 테스트 케이스와 제거된 단언**, **약화된 단언**(`toBe(x)` → `toBeTruthy()`), 항상 참인 동어반복, 예외를 삼키는 `catch {}` / `except: pass`, bare 억제 주석(`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), 계약 위변조를 탐지합니다. 동시에 `items.iter().skip(1)` 같은 정상 코드와 건드리지 않은 기존 레거시 라인은 그대로 허용합니다.
- **종료 전 실제 검증 재실행 (`Stop` / `AfterAgent`)** — 저장소에 `rattle.toml` 또는 `.rattle/contract.json`이 선언되어 있으면 `open_goals`가 비워지고 `ensures` 명령이 통과할 때까지 종료를 차단합니다(규칙별 타임아웃, 전체 시간 예산, 서킷 브레이커로 무한 루프를 방지합니다).
- **컨텍스트를 가볍게 유지** — 매 대화를 부풀리는 대신 세션 시작 시 약 1 KB의 간결한 규칙 지시문만 주입합니다.
- **정직한 증거로 마감** — 비자명한 코드 변경은 `Verified:`, `Open goals:`, `Axioms:`를 명시적으로 보고하며, 실제로 막힌 작업은 가짜 통과 대신 `status: "blocked"`로 정직하게 에스컬레이션합니다.

---

## 지원 에이전트

| 에이전트 | 규칙 / 스킬 | 도구 가드 (`PreToolUse`) | Stop 게이트 (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | 권고 로그 | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose 외 10개 이상** | ✅ | — | — | ✅ |

세부 기능 매트릭스와 정직한 강제 경계 → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## 커맨드 및 모드

| 커맨드 | 용도 |
| --- | --- |
| `/open-rattle [mode]` | 모드 조회 또는 전환 (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | 편집 전에 `requires`, `ensures`, `invariants`, `axioms`, open goals 초안을 작성. |
| `/open-rattle-verify [target]` | 실제 검증을 실행해 open goals를 닫고 3줄 판정을 출력. |
| `/open-rattle-audit [target]` | 약화된 계약, 스킵, 삭제된 테스트, 숨은 공리를 찾는 읽기 전용 적대적 감사. |
| `/open-rattle-axioms [target]` | 신뢰 경계와 명시적 `Axioms:` 목록을 정리. |
| `/open-rattle-help` | 모드, 계약, 훅, CLI, 환경 변수 빠른 참조. |

- **`lite`** — 경량 계약 프롬프트; 거짓 `"done"` 계약에 대해서만 경고합니다.
- **`full` *(기본값)*** — 치팅 편집에 경고하고, Stop 시 `ensures`를 강제 실행합니다.
- **`strict`** — `PreToolUse`에서 치팅 편집과 계약 위변조를 강제 차단하고, Stop 시 `ensures`를 강제 실행합니다.
- **`off`** — 현재 세션 동안 지시문과 훅을 일시 비활성화합니다.

---

## 레퍼런스

<details>
<summary>실행형 계약 (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

`open-rattle init`을 실행해 저장소 수준 `rattle.toml`을 생성합니다:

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

`open-rattle contract init --issue FEAT-42`를 실행해 태스크 단위 `.rattle/contract.json`을 생성합니다:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"`은 Stop을 차단하고 충족되지 않은 체크 목록을 출력합니다.
- `status: "done"` / `"closed"`도 비어 있지 않은 `open_goals`를 거부하고 모든 `ensures` 명령을 재실행합니다.
- `status: "blocked"` / `"deferred"`는 정직한 에스컬레이션이 깔끔하게 종료되도록 허용합니다.

</details>

<details>
<summary>CLI 커맨드</summary>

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
<summary>환경 변수 및 상태표시줄 배지</summary>

| 변수 | 용도 |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | 기본 모드 (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | 훅 주입을 받을 서브에이전트 타입을 필터링하는 정규식. |
| `OPEN_RATTLE_GUARD` | `0`으로 설정하면 `PreToolUse` / `BeforeTool` 검사를 비활성화. |
| `OPEN_RATTLE_ENSURES` | `0`으로 설정하면 `Stop` / `AfterAgent`의 `ensures` 검사를 비활성화. |
| `OPEN_RATTLE_BYPASS` | `1`로 설정하면 명시적 1회성 우회. |
| `OPEN_RATTLE_STATE_DIR` | 세션 모드 및 서킷 브레이커 상태 디렉터리를 재지정. |
| `OPEN_RATTLE_QUIET_STARTUP` | 시작 안내 메시지를 숨김. |
| `OPEN_RATTLE_HIDE_STATUS` | 선택 사항인 `[RATTLE:*]` Claude Code 상태표시줄 배지(`hooks/rattle-statusline.{sh,ps1}`)를 숨김. |

</details>

---

**문서:** [설치 가이드](../INSTALL.md) · [평가 및 검증](../evals/README.md) · [에이전트 이식성](../docs/agent-portability.md) · [예제](../examples/README.md) · [위협 모델](../docs/threat-model.md) · [변경 이력](../CHANGELOG.md) · [기여 가이드](../.github/CONTRIBUTING.md) · [보안 정책](../.github/SECURITY.md)

**라이선스:** Apache-2.0 — [LICENSE](../LICENSE) 및 [행동 강령](../.github/CODE_OF_CONDUCT.md)을 참고하세요.
<sub><a href="https://github.com/anthropics/rattle">Anthropic의 Rattle</a>에서 영감을 받았습니다. 독립 오픈소스 프로젝트이며 Anthropic과 제휴, 후원 또는 승인 관계가 없습니다.</sub>
