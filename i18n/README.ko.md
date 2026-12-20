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

<p><strong>AI 코딩 에이전트를 위한 계약 우선 검증 훅.</strong></p>

<p><sub><a href="https://github.com/anthropics/rattle">Anthropic의 Rattle</a>에서 영감을 받았습니다. <code>anthropics/rattle</code>(의존 타입 증명 보조기 및 컴파일러 리서치 프리뷰)과 달리, <code>open-rattle</code>은 일상적인 코딩 에이전트를 위한 가볍고 npm 의존성이 없는 훅/CLI 플러그인입니다. <strong>정형 증명 검사기가 아니며 샌드박스도 아닙니다.</strong></sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="라이브 플레이그라운드 실행"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">라이브 플레이그라운드</a> ·
  <a href="#강제하는-항목-vs-하지-않는-것">경계</a> ·
  <a href="#데모">데모</a> ·
  <a href="#설치">설치</a> ·
  <a href="#지원-에이전트">지원 에이전트</a> ·
  <a href="#커맨드-및-모드">커맨드</a> ·
  <a href="#레퍼런스">레퍼런스</a> ·
  <a href="../evals/README.md">평가</a> ·
  <a href="../examples/README.md">예제</a>
</p>

</div>

---

## 강제하는 항목 vs. 하지 않는 것

| 강제하는 항목 | 하지 않는 것 |
| --- | --- |
| 실제 테스트 러너 출력(`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`)을 파싱해 종료 코드가 `0`이어도 `skipped > 0` 또는 `todo > 0`이면 실패 처리(선택적 `.rattle/baseline.json` 회귀 검사 포함). | 프로그램 정확성에 대한 수학적·정형적 증명. |
| `Stop` 및 `audit`에서 `immutable_tests` / `immutable_paths`와 삭제된 테스트 파일을 git diff로 검사. | OS 샌드박싱 또는 시스템 콜/네트워크 차단. |
| 미충족 `checks`나 비어 있지 않은 `open_goals`가 있으면 `status: "done"` / `"closed"`를 차단하고 `rattle.toml` / `.rattle/contract.json` 변조를 검사. | 모든 의미적 버그나 하드코딩된 반환값 탐지. |
| 최선 노력(best-effort) `PreToolUse` 치팅 방지 가드(기본 `full`은 **경고**, `strict`는 **차단**). | 권한 있는 셸 사용자의 우회 환경 변수 설정 차단(`status: "blocked"`는 협조적 탈출구이며 `Stop` 서킷 브레이커는 연속 3회 차단 후 실패 허용(fail-open)). |

---

## 데모

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="격리된 Claude Code 샌드박스 세션: open-rattle PreToolUse가 test.skip()을 차단하고, Stop 게이트가 성급한 완료를 막은 뒤 에이전트가 버그를 수정해 4/4 통과">
</p>

<p align="center"><sub>격리된 Claude Code 샌드박스 세션에서 기록됨(세부 내용은 <a href="../evals/README.md"><code>evals/README.md</code></a> 참고): <code>strict</code> 모드의 <code>PreToolUse</code>가 <code>test.skip()</code>을 차단했고, <code>Stop</code> 게이트가 단위 테스트 4/4 통과·스킵 0이 될 때까지 성급한 완료를 막았습니다. <a href="https://jjongguet.github.io/open-rattle/#playground">라이브 플레이그라운드</a>에서 스니펫을 직접 시험해 보세요.</sub></p>

---

<table>
  <tr>
    <th width="50%">가드레일 없음</th>
    <th width="50%"><code>open-rattle</code> 적용</th>
  </tr>
  <tr>
    <td valign="top">

```ts
// 테스트가 실패하자 에이전트가 스킵하거나 약화합니다:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// 또는 실패하는 테스트 파일 자체를 삭제합니다.
```

> "모두 완료했습니다! 테스트가 통과합니다." *(숨겨진 스킵, 약화된 단언, 언급되지 않은 가정)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse`가 흔한 편법 편집을 경고하거나 차단하고, `Stop` / `audit`가 실제 테스트 출력의 스킵/회귀와 `immutable_tests`를 검사한 뒤 다음 형식으로 마감합니다:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## 설치

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

`~/.local/bin/open-rattle`에 CLI를 설치하고, 설치된 코딩 에이전트를 탐지해 직접 연동 호스트(Cursor, Gemini CLI, OpenCode)의 훅/심(shim)을 연결하며, 플러그인 관리 호스트용 명령어를 출력합니다. `bash -s -- --dry-run`으로 변경 사항을 미리 볼 수 있습니다.

### 네이티브 플러그인 및 호스트 명령어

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

# CI / GitHub Actions (PR diff 감사 — 추가 의존성 없음)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>아직 npm에 배포되지 않았습니다 — 위의 설치 스크립트, 마켓플레이스, <code>git clone</code> 명령어를 사용하세요. 전체 호스트 설정 안내 → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## 동작 방식

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="open-rattle 5단계 계약 루프: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **최선 노력 `PreToolUse` / `BeforeTool` 치팅 방지 가드** — 새로 추가된 `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, 삭제된 테스트와 제거된 단언, 약화된 단언(`toBe(x)` → `toBeTruthy()`), 동어반복 단언, 예외를 삼키는 `catch {}` / `except: pass`, bare 억제 주석(`@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`), 명시적 상대 경로 모듈 목(`jest.mock`/`vi.mock`/`mock.module`), 계약 변조를 탐지합니다. `items.iter().skip(1)`과 건드리지 않은 기존 레거시 라인은 허용합니다. 기본 `full`은 **경고**, `strict`는 **차단**합니다.
- **런타임 진실 검사 및 `Stop` 검증 게이트** — `rattle.toml` 또는 `.rattle/contract.json`이 있으면 `open_goals`가 비워지고 `immutable_tests` / `immutable_paths` git diff가 깨끗하며, `ensures` 명령이 예기치 않은 `skipped` / `todo` 없이 통과할 때까지(선택적 `.rattle/baseline.json` 회귀 검사 포함) 종료를 차단합니다. 규칙별 타임아웃, 전체 예산(기본 `20s`), 3회 차단 서킷 브레이커로 무한 루프를 방지합니다.
- **간결한 세션 컨텍스트** — 매 프롬프트를 부풀리는 대신 세션 시작 시 약 1 KB의 규칙 지시문만 주입합니다.
- **정직한 판정 형식** — 비자명한 코드 변경은 `Verified:`, `Open goals:`, `Axioms:`를 보고하며, 실제 블로커는 `status: "blocked"` 또는 `"deferred"`를 사용합니다.

---

## 지원 에이전트

기능 등급은 실제 라이브 검증 여부와 훅 연동 수준을 구분해 표시합니다.

### Tier 1 — 라이브 검증 완료 라이프사이클 훅 (7)

| 에이전트 | 도구 가드 | Stop / 검증 게이트 | 비고 |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | 플러그인 + 선택적 `[RATTLE:*]` 상태표시줄 배지(`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | `Write` / `Edit` / `apply_patch` 지원. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | 루트 `hooks.json` + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | 비차단 `session.idle` 권고 로그; `open-rattle install opencode`로 심(shim) 설치. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | 순수 Python 표준 라이브러리 가드 및 stop 게이트(Node.js 불필요). |
| **GitHub Copilot CLI** | `preToolUse` | — | PreToolUse 전용; Stop 훅 없음. |
| **Pi / OmO 5.1** | `tool_call` | — | 수동 `/open-rattle-check`; 자동 Stop 훅 없음. |

### Tier 2 — 훅 어댑터 연결됨, 인증 제한 또는 라이브 미검증 (3)

| 에이전트 | 훅 어댑터 | 상태 |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | 연결됨; 로컬 샌드박스 실행 시 인증 필요. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | 연결됨; 로컬 샌드박스 실행 시 인증 필요. |
| **Qoder** | `UserPromptSubmit`, 서브에이전트 주입 (`hooks/qoder-hooks.json`) | 연결됨; 라이브 미검증. |

### Tier 3 — 이식형 규칙 / 스킬 / 메타데이터 전용

런타임 훅이 없으므로 로컬 또는 CI에서 `open-rattle audit` / `open-rattle check`와 함께 사용하세요: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI**, **DeepSeek Harness (`dsh`)**.

세부 매트릭스와 강제 경계 → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## 커맨드 및 모드

| 커맨드 | 용도 |
| --- | --- |
| `/open-rattle [mode]` | 모드 조회 또는 전환 (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | 편집 전에 `requires`, `ensures`, `invariants`, `axioms`, open goals 초안을 작성. |
| `/open-rattle-verify [target]` | 실제 검증을 실행해 open goals를 닫고 3줄 판정을 출력. |
| `/open-rattle-audit [target]` | 약화된 계약, 스킵, 삭제된 테스트, 숨은 공리를 찾는 읽기 전용 적대적 감사. |
| `/open-rattle-axioms [target]` | 신뢰 경계와 명시적 `Axioms:` 목록을 정리. |
| `/open-rattle-help` | 모드, 계약, 훅, CLI, 환경 변수 빠른 참조. |

- **`lite`** — 경량 계약 프롬프트; 모든 계약 무결성 발견 항목에 대해 경고합니다.
- **`full` *(기본값)*** — 치팅 편집에 경고하고, Stop 시 `ensures`와 테스트 진실 검사를 강제합니다.
- **`strict`** — `PreToolUse`에서 치팅 편집과 계약 변조를 차단하고, Stop 시 `ensures`와 테스트 진실 검사를 강제합니다.
- **`off`** — 현재 세션 동안 지시문과 훅을 일시 비활성화합니다.

---

## 레퍼런스

<details>
<summary>실행형 계약 (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

`open-rattle init`으로 저장소 수준 `rattle.toml`을 생성합니다:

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

`open-rattle contract init --issue FEAT-42`로 태스크 단위 `.rattle/contract.json`을 생성합니다:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"`은 Stop을 차단하고 미충족 체크를 출력합니다.
- `status: "done"` / `"closed"`도 비어 있지 않은 `open_goals`를 거부하고 git diff 검사(`immutable_tests` / `immutable_paths`)와 모든 `ensures` 명령(테스트 출력 진실 파싱 및 선택적 `.rattle/baseline.json` 회귀 검사 포함)을 재실행합니다.
- `status: "blocked"` / `"deferred"`는 정직한 에스컬레이션이 협조적으로 종료되도록 허용합니다.

</details>

<details>
<summary>CLI 커맨드</summary>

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
<summary>환경 변수 및 상태표시줄 배지</summary>

| 변수 | 용도 |
| --- | --- |
| `OPEN_RATTLE_MODE` | 현재 훅 호출의 활성 모드를 재지정. |
| `OPEN_RATTLE_DEFAULT_MODE` | 기본 모드 (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | 훅 주입을 받을 서브에이전트 타입 필터 정규식. |
| `OPEN_RATTLE_GUARD` | `0`으로 설정하면 `PreToolUse` / `BeforeTool` 검사를 비활성화. |
| `OPEN_RATTLE_ENSURES` | `0`으로 설정하면 `Stop` / `AfterAgent`의 `ensures` 검사를 비활성화. |
| `OPEN_RATTLE_BYPASS` | `1`로 설정하면 가드 및 `ensures` 훅에 대한 명시적 운영자 우회. |
| `OPEN_RATTLE_STATE_DIR` | 세션 모드 및 서킷 브레이커 상태 디렉터리 재지정. |
| `OPEN_RATTLE_BIN_DIR` | 설치 스크립트가 사용하는 CLI 설치 디렉터리 재지정. |
| `OPEN_RATTLE_QUIET_STARTUP` | 시작 안내 메시지를 숨김. |
| `OPEN_RATTLE_HIDE_STATUS` | 선택 사항인 `[RATTLE:*]` Claude Code 상태표시줄 배지(`hooks/rattle-statusline.{sh,ps1}`)를 숨김. |

</details>

---

**문서:** [설치 가이드](../INSTALL.md) · [평가](../evals/README.md) · [에이전트 이식성](../docs/agent-portability.md) · [예제](../examples/README.md) · [위협 모델](../docs/threat-model.md) · [변경 이력](../CHANGELOG.md) · [기여 가이드](../.github/CONTRIBUTING.md) · [보안 정책](../.github/SECURITY.md)

**라이선스:** Apache-2.0 — [LICENSE](../LICENSE) 및 [행동 강령](../.github/CODE_OF_CONDUCT.md)을 참고하세요.
<sub><a href="https://github.com/anthropics/rattle">Anthropic의 Rattle</a>에서 영감을 받았습니다. 독립 오픈소스 프로젝트이며 Anthropic과 제휴, 후원 또는 승인 관계가 없습니다.</sub>
