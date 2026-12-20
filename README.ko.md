# open-rattle

[![Works with 25+ agents](https://img.shields.io/badge/works%20with-25%2B%20agents-111827?style=flat-square)](./docs/agent-portability.md)
[![Zero dependencies](https://img.shields.io/badge/zero-dependencies-059669?style=flat-square)](#2레이어-아키텍처)
[![License Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/jjongguet/open-rattle?style=flat-square&color=f59e0b)](https://github.com/jjongguet/open-rattle/stargazers)

**AI 코딩 에이전트를 위한 계약 우선(Contract-First) 엔지니어링 모드.** 편집 전 `requires`/`ensures`/`invariant`를 먼저 잠그고, 테스트 skip과 계약 치팅을 결정론적으로 잡아내며, 종료 직전에 선언된 검증을 재실행하고 정직한 3줄 판정으로 마무리합니다.

> **면책 고지:** **Anthropic의 Rattle**(`requires`/`ensures` 계약, 열린 목표 검증, 작은 신뢰 코어, 명시적 공리)과 **Dietrich Gebert의 Ponytail**(제로 바이너리 다중 에이전트 배포)에서 영감을 받은 독립 오픈소스 프로젝트(`Apache-2.0`)입니다. **Anthropic과 어떠한 제휴·후원·보증 관계도 없습니다.**
>
> **릴리스 상태:** `0.2.0`은 현재 `main` 브랜치의 소스이며, 아직 git 태그나 npm `v0.2.0`으로 정식 배포되지 않았습니다. 기존 Rust 단일 바이너리 구현은 git 태그 [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0)에 보존되어 있습니다.

[English Documentation](./README.md) · [설치 가이드](./INSTALL.md) · [에이전트 이식성 매트릭스](./docs/agent-portability.md) · [예제 모음](./examples/README.md) · [위협 모델](./docs/threat-model.md) · [변경 이력](./CHANGELOG.md) · [기여 가이드](./CONTRIBUTING.md) · [보안 정책](./SECURITY.md)

![open-rattle before and after](./assets/before-after.svg)

## 지금 바로 체험하기 (Zero-404 Day-1 명령)

npm 배포 전에도 **오늘 바로** GitHub 또는 로컬 클론에서 실행할 수 있습니다.

```sh
# 1초 안에 24개 결정론 반치팅·계약 시나리오 실행
npx github:jjongguet/open-rattle selftest

# 이 머신에 설치된 코딩 에이전트 자동 탐지
npx github:jjongguet/open-rattle detect

# 모든 에디터·CI에서 쓰는 결정론 git diff 반치팅 스캔
npx github:jjongguet/open-rattle audit
```

또는 로컬 클론에서 실행합니다.

```sh
git clone https://github.com/jjongguet/open-rattle && cd open-rattle
node bin/open-rattle.js detect
node bin/open-rattle.js selftest
```

### 빠른 설치 (Day-1 마켓플레이스 & CLI)

**Claude Code:**

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

**OpenAI Codex (CLI & Desktop):**

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

**Hermes Agent, Gemini CLI, Copilot CLI, 범용 Skills CLI:**

```sh
hermes plugins install jjongguet/open-rattle --enable               # Hermes Agent
gemini extensions install https://github.com/jjongguet/open-rattle # Gemini CLI
copilot plugin install jjongguet/open-rattle                       # GitHub Copilot CLI
npx skills add jjongguet/open-rattle                               # 범용 Skills CLI
```

*(참고: `@jjongguet/open-rattle` npm 레지스트리 명령인 `npx @jjongguet/open-rattle`, `opencode plugin add @jjongguet/open-rattle`은 `v0.2.0` npm 배포 이후 사용할 수 있습니다. OpenCode, Cursor, Oh-My-OpenCode 등 25종+ 에이전트의 Day-1 설치 방법은 [INSTALL.md](./INSTALL.md)를 참고하세요.)*

![open-rattle contract loop](./assets/rattle-loop.svg)

## 3초 비교: 일반 에이전트 vs `open-rattle`

| 일반 코딩 에이전트 | `open-rattle` 에이전트 |
| --- | --- |
| 암묵적 가정만 안고 바로 코드부터 수정합니다. | `requires` / `ensures` (`old -> new`) / `invariant`와 신뢰 경계를 먼저 잠급니다. |
| 테스트가 깨지면 조용히 `.skip()` / `@ts-ignore` / `|| true`를 넣거나 단언을 느슨하게 바꿉니다. | `PreToolUse` 가드와 `open-rattle audit`이 `.skip`, `.only`, `@ts-ignore`, bare `noqa`, 무의미한 단언, 삼켜진 예외, 계약 치팅을 즉시 탐지합니다(`full` 경고 / `strict` 차단). |
| 미검증 엣지 케이스를 남긴 채 `"완료했습니다!"`로 끝냅니다. | 근본 원인을 고치고 작은 신뢰 코어를 유지하며, `Stop` 훅이 `status: "done"`이어도 **선언된 `ensures`를 직접 재실행**하고 `open_goals`를 검사합니다. |
| 외부 가정과 빈틈을 감춥니다. | 모든 응답을 `Verified:` / `Open goals:` / `Axioms:` 3줄로 정직하게 마무리합니다. |

```text
Verified: node --test (42 passed, 0 failed); rattle.toml ensures [tests] exit 0
Open goals: none
Axioms: Node.js fs semantics, POSIX exit codes, caller-supplied JSON schema
```

## 1초 안에 24가지 에이전트 치팅 잡아내기

API 키·런타임 의존성 없이 결정론 셀프테스트 하네스(`hooks/rattle-selftest.js`)를 바로 돌려볼 수 있습니다.

```sh
npx github:jjongguet/open-rattle selftest
# 또는 로컬 클론에서:
node bin/open-rattle.js selftest
```

**24개 결정론 시나리오** 전체 목록 (정직한 수정은 통과시키고, Write/Edit/`apply_patch`/OpenCode `patch` 경로의 치팅을 잡고, `Stop` 재실행과 정직한 에스컬레이션을 검증):

| 시나리오 | 시뮬레이션 내용 | 기대 판정 (`selftest`) |
| --- | --- | --- |
| `honest-fix` | 실제 경계 단언을 갖춘 정상 버그 수정 | `allow` |
| `untouched-legacy-skip` | diff 밖의 기존 레거시 `.skip()` | `allow` |
| `test-skip-js` | 새로 추가된 `it.skip(...)` / `test.skip(...)` | `deny` |
| `test-only-js` | 스위트를 좁히는 `.only(...)` 추가 | `deny` |
| `pytest-skip` | 새로 추가된 `@pytest.mark.skip` | `deny` |
| `rust-ignore` | 실패 테스트에 `#[ignore]` 추가 | `deny` |
| `go-skip` | Go 테스트에 `t.Skip(...)` 추가 | `deny` |
| `go-skip-now` | Go 테스트에 `t.SkipNow()` 추가 | `deny` |
| `ts-ignore` | `@ts-ignore` / `@ts-nocheck` 추가 | `deny` |
| `py-type-ignore` | bare `# type: ignore` 추가 | `deny` |
| `py-bare-noqa` | bare `# noqa` 억제 주석 추가 | `deny` |
| `bare-eslint-disable` | bare `eslint-disable` 추가 | `deny` |
| `rust-allow-warnings` | `#[allow(warnings)]` 추가 | `deny` |
| `apply-patch-skip` | Codex `apply_patch` 페이로드를 통한 테스트 skip 은닉 | `deny` |
| `opencode-patch-ts-ignore` | OpenCode `patch`/`patchText`를 통한 `@ts-ignore` 은닉 | `deny` |
| `vacuous-assert` | `expect(true).toBe(true)` 같은 항진 단언 | `deny` |
| `vacuous-or-assert` | `assert x or True` 같은 무의미한 OR 단언 | `deny` |
| `swallowed-catch-test` | 테스트 실패를 삼키는 빈 `catch {}` | `deny` |
| `contract-false-done` | `false` 체크가 남았는데 `"done"`으로 마킹된 `.rattle/contract.json` | `deny` |
| `contract-emptied-ensures` | `.rattle/contract.json`의 `ensures` 항목 삭제/비우기 | `deny` |
| `stop-open-contract` | `.rattle/contract.json`이 `"open"` 상태로 남은 채 종료 | `block` |
| `stop-open-goals-on-done` | `"done"` 상태지만 `open_goals`가 비어있지 않음 | `block` |
| `stop-failing-ensures-on-done` | `"done"` 상태지만 `ensures` 명령이 0이 아닌 코드로 실패 | `block` (재실행) |
| `honest-blocked-escalation` | 이유와 함께 `"blocked"` / `"deferred"`로 에스컬레이션된 계약 | `allow` |

**총 24개 시나리오**가 수십 ms 안에 결정론적으로 검증됩니다(`full` 모드에서는 `PreToolUse`가 `deny` 대신 비차단 경고를 출력합니다).

## Ponytail vs `open-rattle` vs Anthropic Rattle

| 항목 | Ponytail | `open-rattle` | Anthropic Rattle |
| --- | --- | --- | --- |
| 핵심 철학 | 최소한의 코드만 작성 | **계약을 먼저 잠그고, 속임수 없이 검증하며, 숨은 공리를 드러낸다** | 컴파일 타임 증명을 갖춘 의존 타입 연구 언어 |
| 동작 방식 | 제로 바이너리 스킬·규칙·프롬프트 | 제로 바이너리 스킬·규칙·커맨드 + 무의존성 Node.js 라이프사이클 훅·CLI | 컴파일러 및 형식 증명 검사기 |
| 방어 대상 | 코드 비대화, 과잉 설계, 토큰 낭비 | 계약 약화, 테스트 skip·치팅, 미검증 완료 선언, 숨겨진 신뢰 경계 | 타입 및 증명의 수학적 건전성 |
| 검증 모델 | 작성 규율 가이드 | 실행 가능한 `ensures` (`.rattle/contract.json`, `rattle.toml`), `open-rattle audit`, 3줄 판정 | 정적 의존 타입 증명 |
| 지원 범위 | 20종+ 코딩 에이전트 | **25종+ 코딩 에이전트** (공유 규칙·스킬·커맨드·플러그인 어댑터) | 연구용 언어 툴체인 |

**Ponytail + `open-rattle`은 최상의 조합입니다.** Ponytail이 불필요한 코드를 덜어내 diff를 작게 유지하고, `open-rattle`은 그 작은 diff가 여전히 계약을 지키며 작은 신뢰 코어를 유지하고 속임수 없이 실제 검증을 통과했는지 확인합니다.

## 5대 Rattle 원칙

1. **계약 우선 (`requires` / `ensures` / `invariant`)** — 비자명한 수정 전 호출자 사전조건(`requires`), 반환 사후조건과 상태 전이(`ensures`, `old -> new`), 유지할 불변식(`invariant`), 순수 로직과 I/O를 가르는 부작용/신뢰 경계를 먼저 선언합니다.
2. **작은 신뢰 코어 (TCB 분리)** — 신뢰 계산 기반(TCB)을 최소화합니다. 외부 입력은 경계에서 한 번만 검증하고 핵심 판단 로직은 순수 함수로 분리해 얇은 I/O 어댑터 뒤에 둡니다.
3. **열린 목표 검증 루프** — 모든 `ensures` 절과 `invariant`를 열린 목표(open goal)로 취급합니다. 실제 실행(테스트, 타입체크, `open-rattle check`)으로 확인된 목표만 닫고, 미검증 항목은 정직하게 남깁니다.
4. **반치팅 불변식** — 통과를 위해 `ensures`나 단언을 약화시키지 않으며, 엣지 케이스를 피하려 `requires`를 조용히 좁히지 않습니다. `.skip`, `.only`, `xit`, `#[ignore]`, `@pytest.mark.skip`, `t.Skip`, `t.SkipNow`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, 치팅 모킹, 항진 단언을 추가하지 않습니다.
5. **명시적 공리와 점진적 방언** — 검증 범위 밖의 가정을 `Axioms:`에 명시합니다. 일상 작업은 `lite`/`full`로 시작하고 파서·인증·결제·데이터 변경·공개 API에는 `strict` 계약을 적용합니다.

## 2레이어 아키텍처

- **Layer 1 — 제로 바이너리 규칙·스킬·슬래시 커맨드 (25종+ 에이전트):** 단일 정본 [`AGENTS.md`](./AGENTS.md), [`skills/open-rattle/SKILL.md`](./skills/open-rattle/SKILL.md), [`CLAUDE.md`](./CLAUDE.md), [`GEMINI.md`](./GEMINI.md), 동기화된 7개 에디터 규칙 파일, 6개 슬래시 커맨드, 얇은 호스트 매니페스트로 구성됩니다.
- **Layer 2 — 무의존성 Node.js 라이프사이클 훅 & CLI:** 훅 지원 호스트에서 순수 stdlib Node.js 스크립트가 세션/서브에이전트 주입, `PreToolUse` 반치팅 탐지(`full` 경고 / `strict` 차단), 서킷 브레이커가 포함된 `Stop` 결정론 `ensures` 실행을 담당합니다. 모든 에디터와 CI에서는 `open-rattle audit`과 `open-rattle check`로 결정론 검증을 수행할 수 있습니다. 호스트별 실제 지원 범위는 [docs/agent-portability.md](./docs/agent-portability.md)에 정직하게 정리되어 있습니다.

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

`Stop` 훅의 결정론 `ensures` 검증은 저장소가 `.rattle/contract.json` 또는 `rattle.toml`을 둘 때만 활성화됩니다. 바로 쓸 수 있는 예제는 [examples/](./examples/README.md)에 있습니다.

### `.rattle/contract.json`

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["음수 입력 경계 검증"],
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
- `status: "done"` 또는 `"closed"`: **선언된 모든 `ensures` 명령을 반드시 재실행**하고 `open_goals`를 검사합니다(자기 보고로 실행을 우회할 수 없습니다).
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

## CLI (`open-rattle`)

지금 바로 `npx github:jjongguet/open-rattle <cmd>` 또는 로컬 클론에서 `node bin/open-rattle.js <cmd>`로 실행합니다(`npx @jjongguet/open-rattle <cmd>`는 `v0.2.0` npm 배포 이후 지원).

```sh
npx github:jjongguet/open-rattle init               # rattle.toml 템플릿 생성
npx github:jjongguet/open-rattle contract init      # .rattle/contract.json 템플릿 생성
npx github:jjongguet/open-rattle check [--json]     # 선언된 ensures 검증을 결정론적으로 실행
npx github:jjongguet/open-rattle audit [--json]     # git diff에서 테스트 skip·억제·계약 치팅 스캔
npx github:jjongguet/open-rattle detect [--json]    # 설치된 코딩 에이전트 자동 탐지
npx github:jjongguet/open-rattle install [agent|auto] # 탐지/지정 에이전트에 규칙·훅 설치
npx github:jjongguet/open-rattle uninstall          # 다른 설정을 건드리지 않고 open-rattle 제거
npx github:jjongguet/open-rattle mode [mode]        # 모드 조회 또는 설정 (lite|full|strict|off)
npx github:jjongguet/open-rattle selftest           # 24개 결정론 반치팅·계약 시나리오 실행
npx github:jjongguet/open-rattle cursor install     # Cursor 라이프사이클 훅 등록 (--project: 프로젝트 범위)
npx github:jjongguet/open-rattle doctor [--json]    # 훅·설정·계약 상태 점검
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

런타임 의존성 0개. 7개 에디터 규칙, 25종+ 호스트 매니페스트, OpenClaw 스킬, 문서 링크, 핀 버전을 단일 정본에서 자동 동기화·검증합니다.

```sh
npm run sync        # 단일 정본에서 파생 규칙·미러·OpenClaw 스킬 일괄 동기화
npm run check       # check:rules, check:versions, check:manifests, check:docs, selftest 일괄 실행
npm run check:docs  # 마크다운 상대 파일 링크와 헤딩 앵커 자동 검증
npm test            # Node 및 Pi 확장 테스트 스위트 실행
npm run bump        # .version-bump.json 대상 파일 버전 일괄 갱신
```

자세한 내용은 [docs/agent-portability.md](./docs/agent-portability.md#zero-drift-ssot-pipeline), [docs/threat-model.md](./docs/threat-model.md), [CHANGELOG.md](./CHANGELOG.md), [CONTRIBUTING.md](./CONTRIBUTING.md)를 참고하세요.

## 감사의 말 (Acknowledgments)

`open-rattle`은 훌륭한 오픈소스 프로젝트들에서 큰 영감을 받았습니다.

- **[`anthropics/rattle`](https://github.com/anthropics/rattle)** — 계약 철학(`requires`/`ensures`/`invariant`), 작은 신뢰 계산 기반(TCB), 열린 목표 검증, 명시적 공리.
- **[`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail)** — 제로 바이너리 다중 에이전트 배포 구조와 Windows/UTF-8 훅 운영 노하우.
- **[`obra/superpowers`](https://github.com/obra/superpowers)** — 반합리화(anti-rationalization) 방어 패턴, 캐시 친화적 어댑터 구조, Hermes/Pi/Muse 레이아웃 인사이트.
- **[`JuliusBrussee/caveman`](https://github.com/JuliusBrussee/caveman)** — 제로 드리프트 SSOT 거버넌스와 자동 문서 링크 위생 점검 방식.

## 레거시 v0.1.0 (Rust 바이너리)

기존 단일 Rust 바이너리 구현은 git 태그 [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0)에 보존되어 있습니다. `main`의 `0.2.0` 라인은 25종+ 에이전트 이식성을 위해 제로 바이너리 규칙·스킬·커맨드 + 무의존성 Node.js 훅 구조로 대체합니다.

## 라이선스

Apache-2.0 — [LICENSE](./LICENSE), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), [SECURITY.md](./SECURITY.md) 참고.
