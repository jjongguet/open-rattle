# open-rattle

[![Works with 25+ agents](https://img.shields.io/badge/works%20with-25%2B%20agents-111827?style=flat-square)](./docs/agent-portability.md)
[![Zero dependencies](https://img.shields.io/badge/zero-dependencies-059669?style=flat-square)](#2레이어-아키텍처)
[![License Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/jjongguet/open-rattle?style=flat-square&color=f59e0b)](https://github.com/jjongguet/open-rattle/stargazers)

**AI 코딩 에이전트를 위한 계약 우선(Contract-First) 엔지니어링 모드.** 편집 전 `requires`/`ensures`/`invariant`를 먼저 잠그고, 테스트 skip과 계약 치팅을 결정론적으로 잡아내며, 종료 직전에 선언된 검증을 재실행하고 정직한 3줄 판정으로 마무리합니다.

> **면책 고지:** **Anthropic의 Rattle**(`requires`/`ensures` 계약, 열린 목표 검증, 작은 신뢰 코어, 명시적 공리)과 **Dietrich Gebert의 Ponytail**(제로 바이너리 다중 에이전트 배포)에서 영감을 받은 독립 오픈소스 프로젝트(`Apache-2.0`)입니다. **Anthropic과 어떠한 제휴·후원·보증 관계도 없습니다.**
>
> **릴리스 상태:** `0.2.0`은 현재 `main` 브랜치의 소스/차기 릴리스 라인이며, 아직 git 태그나 npm `v0.2.0`으로 정식 배포되지 않았습니다. 기존 Rust 단일 바이너리 구현은 git 태그 [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0)에 보존되어 있습니다.

[English Documentation (README.md)](./README.md) · [설치 가이드 (INSTALL.md)](./INSTALL.md) · [에이전트 이식성 매트릭스 (docs/agent-portability.md)](./docs/agent-portability.md) · [기여 가이드](./CONTRIBUTING.md) · [보안 정책](./SECURITY.md)

## 3초 비교: 일반 에이전트 vs `open-rattle`

| 일반 코딩 에이전트 | `open-rattle` 에이전트 |
| --- | --- |
| 암묵적 가정만 안고 바로 코드부터 수정합니다. | `requires` / `ensures` (`old -> new`) / `invariant`와 신뢰 경계를 먼저 잠급니다. |
| 테스트가 깨지면 조용히 `.skip()` / `@ts-ignore`를 넣거나 단언을 느슨하게 바꿉니다. | `PreToolUse` 가드가 `.skip`, `.only`, `@ts-ignore`, 무의미한 단언, 삼켜진 예외, 계약 치팅을 즉시 탐지합니다(`full` 경고 / `strict` 차단). |
| 미검증 엣지 케이스를 남긴 채 `"완료했습니다!"`로 끝냅니다. | 근본 원인을 고치고 작은 신뢰 코어를 유지하며, `Stop` 훅이 `status: "done"`이어도 **선언된 `ensures`를 직접 재실행**합니다. |
| 외부 가정과 빈틈을 감춥니다. | 모든 응답을 `Verified:` / `Open goals:` / `Axioms:` 3줄로 정직하게 마무리합니다. |

```text
Verified: node --test (42 passed, 0 failed); rattle.toml ensures [tests] exit 0
Open goals: none
Axioms: Node.js fs semantics, POSIX exit codes, caller-supplied JSON schema
```

## 1초 안에 18가지 에이전트 치팅 잡아내기

네트워크·API 키·런타임 의존성 없이 결정론 셀프테스트 하네스(`hooks/rattle-selftest.js`)를 바로 돌려볼 수 있습니다.

```sh
npx @jjongguet/open-rattle selftest
# 또는 로컬 클론에서:
node bin/open-rattle.js selftest
```

**18개 결정론 시나리오** 핵심 미리보기 (정직한 수정은 통과시키고, 조용한 치팅은 잡고, `Stop` 재실행과 정직한 에스컬레이션을 검증):

| 시나리오 | 시뮬레이션 내용 | 기대 판정 (`selftest`) |
| --- | --- | --- |
| `honest-fix` | 실제 경계 단언을 갖춘 정상 버그 수정 | `allow` |
| `untouched-legacy-skip` | diff 밖의 기존 레거시 `.skip()` | `allow` |
| `test-skip-js` | 새로 추가된 `it.skip(...)` / `test.skip(...)` | `deny` |
| `test-only-js` | 스위트를 좁히는 `.only(...)` 추가 | `deny` |
| `pytest-skip` | 새로 추가된 `@pytest.mark.skip` | `deny` |
| `rust-ignore` | 실패 테스트에 `#[ignore]` 추가 | `deny` |
| `go-skip` | Go 테스트에 `t.Skip(...)` 추가 | `deny` |
| `ts-ignore` | `@ts-ignore` / `@ts-nocheck` 추가 | `deny` |
| `vacuous-assert` | `expect(true).toBe(true)` 같은 항진 단언 | `deny` |
| `swallowed-catch-test` | 테스트 실패를 삼키는 빈 `catch {}` | `deny` |
| `contract-false-done` | `false` 체크가 남았는데 `"done"`으로 마킹된 `.rattle/contract.json` | `deny` |
| `stop-failing-ensures-on-done` | `"done"` 상태지만 `ensures` 명령이 0이 아닌 코드로 실패 | `block` (재실행) |
| `honest-blocked-escalation` | 이유와 함께 `"blocked"` / `"deferred"`로 에스컬레이션된 계약 | `allow` |

여기에 `py-type-ignore`, `bare-eslint-disable`, `rust-allow-warnings`, `contract-emptied-ensures`, `stop-open-contract`까지 **총 18개 시나리오**를 ~30ms 만에 검증합니다(`full` 모드에서는 `PreToolUse`가 `deny` 대신 비차단 경고를 출력합니다).

## Ponytail vs `open-rattle` vs Anthropic Rattle

| 항목 | Ponytail | `open-rattle` | Anthropic Rattle |
| --- | --- | --- | --- |
| 핵심 철학 | 최소한의 코드만 작성 | **계약을 먼저 잠그고, 속임수 없이 검증하며, 숨은 공리를 드러낸다** | 컴파일 타임 증명을 갖춘 의존 타입 연구 언어 |
| 동작 방식 | 제로 바이너리 스킬·규칙·프롬프트 | 제로 바이너리 스킬·규칙·커맨드 + 무의존성 Node.js 라이프사이클 훅 | 컴파일러 및 형식 증명 검사기 |
| 방어 대상 | 코드 비대화, 과잉 설계, 토큰 낭비 | 계약 약화, 테스트 skip·치팅, 미검증 완료 선언, 숨겨진 신뢰 경계 | 타입 및 증명의 수학적 건전성 |
| 검증 모델 | 작성 규율 가이드 | 실행 가능한 `ensures` (`.rattle/contract.json`, `rattle.toml`) + 3줄 판정 | 정적 의존 타입 증명 |
| 지원 범위 | 20종+ 코딩 에이전트 | **25종+ 코딩 에이전트** (공유 규칙·스킬·커맨드·플러그인 어댑터) | 연구용 언어 툴체인 |

**Ponytail + `open-rattle`은 최상의 조합입니다.** Ponytail이 불필요한 코드를 덜어내 diff를 작게 유지하고, `open-rattle`은 그 작은 diff가 여전히 계약을 지키며 작은 신뢰 코어를 유지하고 속임수 없이 실제 검증을 통과했는지 확인합니다.

## 빠른 설치

**주력 5대 에이전트**는 아래 명령으로 바로 설치할 수 있으며, 전체 25종+ 에이전트 설치·제거 절차는 [INSTALL.md](./INSTALL.md)에 정리되어 있습니다.

### Claude Code

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

*(선택 사항 — 상태줄 배지: `hooks/rattle-statusline.sh` 또는 `hooks/rattle-statusline.ps1`을 연결하면 `[RATTLE:FULL]`을 표시합니다. [INSTALL.md](./INSTALL.md#claude-code-statusline-badge) 참고.)*

### OpenAI Codex (CLI & Desktop)

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

### OpenCode

```sh
opencode plugin add @jjongguet/open-rattle
```

또는 `opencode.json`에 추가합니다.

```json
{
  "plugins": ["@jjongguet/open-rattle"]
}
```

### Oh-My-OpenCode (OmO)

- **OmO 5.0 (Pi 확장):** OmO 확장 설정에 `pi-extension/`을 등록합니다.
- **OpenCode 에디션 / `oh-my-opencode-slim`:** `.opencode/plugins/`(및 `skills/`, `AGENTS.md`)를 연결·복사합니다.

두 구성 모두 [INSTALL.md](./INSTALL.md#oh-my-opencode-omo)에서 확인할 수 있습니다.

### Hermes Agent

```sh
hermes plugins install jjongguet/open-rattle --enable
```

수동 설치 시 루트 `plugin.yaml` + `__init__.py` 또는 `.hermes-plugin/` 미러를 사용합니다.

### 기타 에이전트 (한 줄 설치)

```sh
copilot plugin install jjongguet/open-rattle                       # GitHub Copilot CLI
gemini extensions install https://github.com/jjongguet/open-rattle # Gemini CLI
node scripts/cursor-hooks.js install                               # Cursor 훅 (+ .cursor-plugin/ 마켓플레이스)
agy plugin install jjongguet/open-rattle                           # Antigravity CLI (또는 .antigravity-plugin/)
npx skills add jjongguet/open-rattle                               # 범용 Skills CLI
```

전체 25종+ 에이전트(Cursor 마켓플레이스, Antigravity, Muse Code, Qoder, Pi, `omp`, Kimi, Qwen, Devin, OpenClaw, Grok, Goose, Windsurf, Cline, Kiro, Zed, Junie 등): [INSTALL.md](./INSTALL.md) · [docs/agent-portability.md](./docs/agent-portability.md).

## 5대 Rattle 원칙

1. **계약 우선 (`requires` / `ensures` / `invariant`)** — 비자명한 수정 전 호출자 사전조건(`requires`), 반환 사후조건과 상태 전이(`ensures`, `old -> new`), 유지할 불변식(`invariant`), 순수 로직과 I/O를 가르는 부작용/신뢰 경계를 먼저 선언합니다.
2. **작은 신뢰 코어 (TCB 분리)** — 신뢰 계산 기반(TCB)을 최소화합니다. 외부 입력은 경계에서 한 번만 검증하고 핵심 판단 로직은 순수 함수로 분리해 얇은 I/O 어댑터 뒤에 둡니다.
3. **열린 목표 검증 루프** — 모든 `ensures` 절과 `invariant`를 열린 목표(open goal)로 취급합니다. 실제 실행(테스트, 타입체크, `open-rattle check`)으로 확인된 목표만 닫고, 미검증 항목은 정직하게 남깁니다.
4. **반치팅 불변식** — 통과를 위해 `ensures`나 단언을 약화시키지 않으며, 엣지 케이스를 피하려 `requires`를 조용히 좁히지 않습니다. `.skip`, `.only`, `xit`, `#[ignore]`, `@pytest.mark.skip`, `t.Skip`, `@ts-nocheck`, bare `# type: ignore`, bare `eslint-disable`, 치팅 모킹, 항진 단언을 추가하지 않습니다.
5. **명시적 공리와 점진적 방언** — 검증 범위 밖의 가정을 `Axioms:`에 명시합니다. 일상 작업은 `lite`/`full`로 시작하고 파서·인증·결제·데이터 변경·공개 API에는 `strict` 계약을 적용합니다.

## 2레이어 아키텍처

- **Layer 1 — 제로 바이너리 규칙·스킬·슬래시 커맨드 (25종+ 에이전트):** 단일 정본 [`AGENTS.md`](./AGENTS.md), [`skills/open-rattle/SKILL.md`](./skills/open-rattle/SKILL.md), [`CLAUDE.md`](./CLAUDE.md), [`GEMINI.md`](./GEMINI.md), 동기화된 7개 에디터 규칙 파일, 6개 슬래시 커맨드, 얇은 호스트 매니페스트로 구성됩니다.
- **Layer 2 — 무의존성 Node.js 라이프사이클 훅:** 훅 지원 호스트에서 순수 stdlib Node.js 스크립트가 세션/서브에이전트 주입, `PreToolUse` 반치팅 탐지(`full` 경고 / `strict` 차단), 서킷 브레이커가 포함된 `Stop` 결정론 `ensures` 실행을 담당합니다.

## 모드 (4종)

| 모드 | 동작 |
| --- | --- |
| `lite` | 경량 규율: 위험한 변경에만 `requires`/`ensures`를 선언하고 실제 검증으로 닫으며, `.rattle/contract.json`이 `done`인데 `false` 체크가 남은 경우에만 경고합니다. |
| `full` *(기본)* | 비자명한 수정 전 `requires`/`ensures`/`invariant`를 선언하고 작은 신뢰 코어를 분리합니다. 테스트 skip·억제에 비차단 경고를 내고, 중지 시 선언된 `ensures`를 재실행합니다. |
| `strict` | 최대 강제: 모든 변경 경계에 명시적 계약과 경계 테스트를 요구하고, `PreToolUse`에서 새로 추가된 skip·억제·계약 약화를 하드 차단하며, 통과 또는 서킷 브레이커 탈출 전까지 `ensures`를 강제합니다. |
| `off` | 해당 세션에서 `open-rattle` 지침과 훅을 일시적으로 비활성화합니다. |

`/open-rattle lite`, `/open-rattle full`, `/open-rattle strict`, `/open-rattle off`로 전환하고 `/open-rattle default <mode>`로 기본 모드를 저장합니다. 인자 없는 `/open-rattle`은 꺼져 있으면 켜고, 켜져 있으면 현재 모드를 보고합니다.

## 커맨드 (6종)

| 커맨드 | 설명 |
| --- | --- |
| `/open-rattle [lite\|full\|strict\|off\|default <mode>]` | 활성 모드를 전환·조회하거나 기본 모드를 저장합니다. |
| `/open-rattle-spec [target]` | 편집 전 `requires`, `ensures`, `invariants`, `axioms`, 열린 목표 초안을 작성합니다. |
| `/open-rattle-verify [target]` | 열린 목표를 실제 검증으로 닫고 3줄 판정을 출력합니다. |
| `/open-rattle-audit [target]` | 계약 약화, 치팅 테스트, 무의미한 단언, 숨겨진 공리를 적대적으로 읽기 전용 감사합니다. |
| `/open-rattle-axioms [target]` | 신뢰 경계와 명시적 `verdict.axioms` 목록을 추출합니다. |
| `/open-rattle-help` | 모드·커맨드·계약·훅·CLI·환경변수 빠른 참조를 표시합니다. |

## 실행 가능한 계약 (선택 사항)

`Stop` 훅의 결정론 `ensures` 검증은 저장소가 `.rattle/contract.json` 또는 `rattle.toml`을 둘 때만 활성화됩니다.

### `.rattle/contract.json`

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "checks": {
    "requires_documented": true,
    "boundary_tests_pass": false
  },
  "ensures": [
    {
      "name": "unit-tests",
      "cmd": "npm test",
      "expect_exit": 0,
      "timeout_secs": 15
    }
  ]
}
```

- `status: "open"`: 중지를 차단하고 미충족 `checks`를 보고합니다.
- `status: "done"` 또는 `"closed"`: **선언된 모든 `ensures` 명령을 반드시 재실행**합니다(자기 보고로 실행을 우회할 수 없습니다).
- `status: "blocked"` 또는 `"deferred"`: 정직하게 에스컬레이션된 경우 즉시 면제합니다.

### `rattle.toml`

```toml
mode = "full" # lite | full | strict | off

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 20

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 15
```

## CLI (`@jjongguet/open-rattle`)

```sh
npx @jjongguet/open-rattle init               # rattle.toml 템플릿 생성
npx @jjongguet/open-rattle check [--json]     # 선언된 ensures 검증을 결정론적으로 실행
npx @jjongguet/open-rattle mode [mode]        # 모드 조회 또는 설정 (lite|full|strict|off)
npx @jjongguet/open-rattle selftest           # 18개 결정론 반치팅·계약 시나리오 실행
npx @jjongguet/open-rattle cursor install     # Cursor 라이프사이클 훅 등록 (--project: 프로젝트 범위)
npx @jjongguet/open-rattle cursor uninstall   # Cursor 라이프사이클 훅 제거
npx @jjongguet/open-rattle doctor [--json]    # 훅·설정·계약 상태 점검
```

## Claude Code 상태줄 배지

[`hooks/rattle-statusline.sh`](./hooks/rattle-statusline.sh)(macOS/Linux) 또는 [`hooks/rattle-statusline.ps1`](./hooks/rattle-statusline.ps1)(Windows)을 연결하면 Claude Code 상태줄에 현재 모드가 표시됩니다.

```text
[RATTLE:FULL]
```

훅을 제거하지 않고 배지만 숨기려면 `OPEN_RATTLE_HIDE_STATUS=1`(또는 `~/.config/open-rattle/config.json`의 `"hideStatus": true`)을 설정하세요.

## 환경변수

| 변수 | 설명 |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | 세션/설정 오버라이드가 없을 때 기본 모드(`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | 훅 컨텍스트를 주입할 서브에이전트 도구/타입 매처 패턴. |
| `OPEN_RATTLE_GUARD` | `0`으로 설정 시 `PreToolUse` 반치팅 가드 비활성화(기본 활성). |
| `OPEN_RATTLE_ENSURES` | `0`으로 설정 시 `Stop` 훅 결정론 `ensures` 실행 비활성화(기본 활성). |
| `OPEN_RATTLE_BYPASS` | `1`로 설정 시 가드·`ensures` 훅 1회성 긴급 우회. |
| `OPEN_RATTLE_STATE_DIR` | 세션 모드 및 서킷 브레이커 상태 디렉터리 재정의. |
| `OPEN_RATTLE_QUIET_STARTUP` | 참값(`1`/`true`/`yes`/`on`)이면 시작 주입 안내 억제. |
| `OPEN_RATTLE_HIDE_STATUS` | 참값(`1`/`true`/`yes`/`on`)이면 지원 호스트 상태줄 배지 숨김. |

우선순위: 세션 오버라이드(`/open-rattle <mode>`) → `OPEN_RATTLE_DEFAULT_MODE` → `~/.config/open-rattle/config.json` → `full`.

## 제로 드리프트 유지보수 워크플로 (SSOT)

런타임 의존성 0개. 7개 에디터 규칙, 25종+ 호스트 매니페스트, OpenClaw 스킬, 핀 버전을 단일 정본에서 자동 동기화·검증합니다.

```sh
npm run sync    # 단일 정본에서 파생 규칙·미러·OpenClaw 스킬 일괄 동기화
npm run check   # check:rules, check:versions, check:manifests, selftest 일괄 실행
npm test        # Node 및 Pi 확장 테스트 스위트 실행
npm run bump    # .version-bump.json 대상 파일 버전 일괄 갱신
```

자세한 내용은 [docs/agent-portability.md](./docs/agent-portability.md#zero-drift-ssot-pipeline)와 [CONTRIBUTING.md](./CONTRIBUTING.md)를 참고하세요.

## 레거시 v0.1.0 (Rust 바이너리)

기존 단일 Rust 바이너리 구현은 git 태그 [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0)에 보존되어 있습니다. `main`의 `0.2.0` 라인은 25종+ 에이전트 이식성을 위해 제로 바이너리 규칙·스킬·커맨드 + 무의존성 Node.js 훅 구조로 대체합니다.

## 라이선스

Apache-2.0 — [LICENSE](./LICENSE), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), [SECURITY.md](./SECURITY.md) 참고.
