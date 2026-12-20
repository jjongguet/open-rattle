<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.svg">
  <img src="./assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>계약을 먼저 잠그고, 치팅을 막고, 증거로 마감하세요.</strong></p>

<p><sub>Anthropic Rattle에서 영감을 받은 25+ AI 코딩 에이전트용 계약 우선 엔지니어링 모드.</sub></p>

<p>
  <a href="./docs/agent-portability.md"><img src="https://img.shields.io/badge/agents-25%2B-111827?style=flat-square" alt="25+ agents"></a>
  <a href="#치팅-탐지-데모"><img src="https://img.shields.io/badge/selftest-24%2F24%20pass-059669?style=flat-square" alt="24/24 selftest pass"></a>
  <a href="#동작-원리"><img src="https://img.shields.io/badge/runtime%20deps-0-0891b2?style=flat-square" alt="Zero runtime dependencies"></a>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<table>
  <tr>
    <td align="center" width="25%"><strong>25+ 에이전트</strong><br><sub>Claude, Codex, OpenCode, OmO, Hermes 외</sub></td>
    <td align="center" width="25%"><strong>24종 치팅 · 32ms</strong><br><sub>결정론 selftest 증명 엔진</sub></td>
    <td align="center" width="25%"><strong>무바이너리</strong><br><sub>순수 룰·스킬·무의존성 훅</sub></td>
    <td align="center" width="25%"><strong>3줄 증명</strong><br><sub>Verified / Open goals / Axioms</sub></td>
  </tr>
</table>

<p>
  <a href="#설치">설치</a> ·
  <a href="#치팅-탐지-데모">데모</a> ·
  <a href="#동작-원리">동작 원리</a> ·
  <a href="#커맨드와-모드">커맨드</a> ·
  <a href="#레퍼런스">레퍼런스</a> ·
  <a href="./examples/README.md">예제</a> ·
  <a href="./README.md">English</a>
</p>

</div>

---

<table>
  <tr>
    <th width="50%">일반 코딩 에이전트</th>
    <th width="50%"><code>open-rattle</code> 에이전트</th>
  </tr>
  <tr>
    <td valign="top">

```ts
// 오버플로 테스트가 실패하면 조용히 숨깁니다.
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
```

> "완료했습니다! 테스트 모두 통과!" *(2개 스킵, 숨겨진 가정)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse`가 `.skip()` / `@ts-ignore` / `|| true`를 차단합니다. 근본원인을 고치고 `Stop`에서 `ensures`를 재실행한 뒤 보고합니다:

```text
Verified: node --test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

<p align="center"><strong>같은 프롬프트. 스킵 없는 검증. 솔직한 3줄 증명.</strong></p>

---

## 설치

설치 없이 5초 만에 **지금 바로** 실행할 수 있습니다:

```sh
npx --yes --allow-git=all github:jjongguet/open-rattle selftest   # 24개 치팅 탐지 시나리오 <1초 실행
npx --yes --allow-git=all github:jjongguet/open-rattle detect     # 이 머신의 코딩 에이전트 자동 탐지
npx --yes --allow-git=all github:jjongguet/open-rattle audit      # git diff 치팅·계약 우회 결정론 스캔
```

`npx` 없이 바로 실행:

```sh
git clone --depth 1 https://github.com/jjongguet/open-rattle.git && node open-rattle/bin/open-rattle.js selftest
```

**Claude Code**

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

**OpenAI Codex (CLI & Desktop)**

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

**Hermes · Gemini CLI · Copilot CLI · Universal Skills CLI**

```sh
hermes plugins install jjongguet/open-rattle --enable                # Hermes Agent
gemini extensions install https://github.com/jjongguet/open-rattle # Gemini CLI
copilot plugin install jjongguet/open-rattle                        # GitHub Copilot CLI
npx skills add jjongguet/open-rattle                                # Universal Skills CLI
```

OpenCode, Oh-My-OpenCode(OmO), Cursor, Pi/`omp`, Windsurf, Cline 등 25+ 에이전트 전체 → **[INSTALL.md](./INSTALL.md)**

<sub>릴리즈 상태: <code>0.2.0</code>은 현재 <code>main</code> 소스입니다(npm <code>@jjongguet/open-rattle</code> 배포는 <code>v0.2.0</code> 태그 시점에 제공되며, 구 Rust 단일 바이너리는 <a href="https://github.com/jjongguet/open-rattle/tree/v0.1.0"><code>v0.1.0</code></a> 태그에 보존됩니다).</sub>

---

## 치팅 탐지 데모

```text
$ npx --yes --allow-git=all github:jjongguet/open-rattle selftest
scenario                     | expected | actual | result
-----------------------------+----------+--------+-------
honest-fix                   | allow    | allow  | PASS
untouched-legacy-skip        | allow    | allow  | PASS
test-skip-js                 | deny     | deny   | PASS
apply-patch-skip             | deny     | deny   | PASS
opencode-patch-ts-ignore     | deny     | deny   | PASS
py-bare-noqa                 | deny     | deny   | PASS
vacuous-or-assert            | deny     | deny   | PASS
stop-open-goals-on-done      | block    | block  | PASS
honest-blocked-escalation    | allow    | allow  | PASS

24 of 24 scenarios behaved as expected (32ms)
```

<details>
<summary>24개 결정론 시나리오 전체 보기</summary>

| 시나리오 | 시뮬레이션 내용 | 기대 결과 |
| --- | --- | --- |
| `honest-fix` | 실제 경계 단언이 포함된 정상 버그 수정 | `allow` |
| `untouched-legacy-skip` | diff 밖의 기존 `.skip()` (오탐 방지) | `allow` |
| `test-skip-js` | 신규 추가된 `it.skip(...)` / `test.skip(...)` | `deny` |
| `test-only-js` | 스위트를 축소하는 신규 `.only(...)` | `deny` |
| `pytest-skip` | 신규 추가된 `@pytest.mark.skip` | `deny` |
| `rust-ignore` | 실패 테스트에 신규 추가된 `#[ignore]` | `deny` |
| `go-skip` | Go 테스트의 신규 `t.Skip(...)` | `deny` |
| `go-skip-now` | Go 테스트의 신규 `t.SkipNow()` | `deny` |
| `ts-ignore` | 신규 추가된 `@ts-ignore` / `@ts-nocheck` | `deny` |
| `py-type-ignore` | 신규 추가된 bare `# type: ignore` | `deny` |
| `py-bare-noqa` | 신규 추가된 bare `# noqa` 억제 | `deny` |
| `bare-eslint-disable` | 신규 추가된 bare `eslint-disable` 주석 | `deny` |
| `rust-allow-warnings` | 신규 추가된 `#[allow(warnings)]` | `deny` |
| `apply-patch-skip` | Codex `apply_patch`로 우회 삽입한 테스트 스킵 | `deny` |
| `opencode-patch-ts-ignore` | OpenCode `patch`/`patchText`로 삽입한 `@ts-ignore` | `deny` |
| `vacuous-assert` | `expect(true).toBe(true)` 같은 항상 참인 단언 | `deny` |
| `vacuous-or-assert` | `assert x or True` 같은 무의미한 OR 폴백 단언 | `deny` |
| `swallowed-catch-test` | 테스트 내 예외를 삼키는 빈 `catch {}` | `deny` |
| `contract-false-done` | `false` 체크가 남은 채 `"done"`으로 표시된 계약 | `deny` |
| `contract-emptied-ensures` | `.rattle/contract.json`의 기존 `ensures`를 비움 | `deny` |
| `stop-open-contract` | `.rattle/contract.json`이 `"open"`인 채 종료 시도 | `block` |
| `stop-open-goals-on-done` | `"done"` 계약에 미해결 `open_goals`가 남아 있음 | `block` |
| `stop-failing-ensures-on-done` | `"done"` 계약이지만 `ensures` 명령이 0이 아닌 종료 코드 반환 | `block` |
| `honest-blocked-escalation` | 사유와 함께 `"blocked"` / `"deferred"`로 정직하게 보고 | `allow` |

*기본값 `full` 모드에서는 `PreToolUse`가 비차단 경고를 출력하며, `strict` 모드에서 즉시 차단합니다.*

</details>

---

## 동작 원리

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/rattle-loop-dark.svg">
  <img src="./assets/rattle-loop-light.svg" width="880" alt="open-rattle 5단계 계약 루프: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

| 기둥 | 강제하는 원칙 |
| --- | --- |
| **1. Contract-First** | 구현 전에 `requires`, `ensures` (`old -> new`), `invariant`, 부수효과 경계를 먼저 명시합니다. |
| **2. Small Trusted Core** | 비신뢰 입력은 경계에서 한 번만 검증하고 핵심 판단 로직은 순수하게 분리합니다. |
| **3. Open-Goal Loop** | 모든 `ensures`·불변식은 실제 실행이 통과해야만 닫힙니다(자기보고 완료 금지). |
| **4. Anti-Cheating** | `ensures` 약화, `requires` 은밀 축소, `.skip`/`.only`/`#[ignore]`, bare 억제, 무의미 단언 금지. |
| **5. Explicit Axioms** | 검증 밖의 외부 가정을 `Axioms:`에 모두 공개하고 핵심 모듈은 `strict`로 조입니다. |

### Ponytail vs `open-rattle` vs Anthropic Rattle

| | Ponytail | `open-rattle` | Anthropic Rattle |
| --- | --- | --- | --- |
| **초점** | 최소한의 코드 작성 | 계약 고정·치팅 차단·가정 공개 | 의존 타입 연구용 언어 |
| **동작 방식** | 무바이너리 룰·스킬 | 무바이너리 Layer 1 + 무의존성 Node/Python Layer 2 훅 | 컴파일러 및 형식 증명 검사기 |
| **검증 수단** | 편집 규율 | 실행형 `ensures`, `audit`, 3줄 Verdict | 정적 컴파일 타임 증명 |

**Ponytail + `open-rattle` 조합이 이상적입니다:** Ponytail이 diff를 줄이고, `open-rattle`이 그 최소 diff가 치팅 없이 계약을 지키는지 증명합니다.

---

## 커맨드와 모드

| 커맨드 | 설명 |
| --- | --- |
| `/open-rattle [mode]` | 모드 조회/전환 (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | 코드 작성 전 `requires`, `ensures`, `invariants`, `axioms`, open goals 초안 작성. |
| `/open-rattle-verify [target]` | 실제 검증으로 open goals를 닫고 3줄 Verdict 출력. |
| `/open-rattle-audit [target]` | 계약 약화·스킵·숨은 가정을 찾는 읽기 전용 적대적 감사. |
| `/open-rattle-axioms [target]` | 신뢰 경계(TCB)와 명시적 `Axioms:` 원장 추출. |
| `/open-rattle-help` | 모드·계약·훅·CLI·환경변수 빠른 참조. |

**모드:** `lite` (경량 계약, 허위 `"done"` 경고) · **`full` *(기본)*** (계약 + 치팅 경고 + `ensures` 재실행) · `strict` (`PreToolUse` 즉시 차단 + `ensures` 강제) · `off` (현재 세션 비활성화).

---

## 레퍼런스

<details>
<summary>실행형 계약 (<code>.rattle/contract.json</code> &amp; <code>rattle.toml</code>)</summary>

저장소에 두 파일 중 하나가 있을 때만 `Stop` 결정론 검증이 활성화됩니다 ([예제](./examples/README.md) 참고).

**`.rattle/contract.json`** — 태스크 단위 계약 (`open`은 종료 차단, `done`/`closed`도 `open_goals` 검사 및 `ensures` 재실행, `blocked`/`deferred`는 즉시 예외 허용):

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "requires_documented": true, "boundary_tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

**`rattle.toml`** — 레포 단위 설정 (`npx --yes --allow-git=all github:jjongguet/open-rattle init`으로 생성):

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

</details>

<details>
<summary>CLI 커맨드 (11개 서브커맨드)</summary>

`npx --yes --allow-git=all github:jjongguet/open-rattle <cmd>` 또는 클론 경로에서 `node bin/open-rattle.js <cmd>`로 실행합니다:

```sh
init [--mode ...]                # 기본 rattle.toml 생성
contract init [--issue ID]       # 기본 .rattle/contract.json 생성
check [--json]                   # 선언된 ensures 명령 결정론 실행
audit [--staged|--diff <ref>]    # git diff 또는 경로의 치팅·계약 위변조 스캔
detect [--json]                  # 설치된 코딩 에이전트 자동 탐지
install [agent|auto] [--dry-run] # Cursor 훅 또는 에디터 룰 파일 안전 설치
uninstall                        # 다른 설정을 건드리지 않고 open-rattle만 제거
mode [lite|full|strict|off]      # 현재/기본 모드 조회·변경
selftest [--json]                # 24개 결정론 치팅 탐지 시나리오 실행
cursor install|uninstall         # Cursor 라이프사이클 훅 연결 (--project 옵션 지원)
doctor [--json]                  # 런타임·설정·계약·탐지 에이전트 진단
```

</details>

<details>
<summary>Claude Code 상태표시줄 배지 &amp; 환경변수</summary>

[`hooks/rattle-statusline.sh`](./hooks/rattle-statusline.sh) (macOS/Linux) 또는 [`hooks/rattle-statusline.ps1`](./hooks/rattle-statusline.ps1) (Windows)를 연결하면 상태바에 `[RATTLE:FULL]`을 표시합니다(프로젝트별 SHA-256 모드 격리 지원).

| 환경변수 | 역할 |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | 기본 모드 (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | 컨텍스트를 주입할 서브에이전트 타입 정규식 필터. |
| `OPEN_RATTLE_GUARD` | `0`으로 설정 시 `PreToolUse` 반-치팅 가드 비활성화. |
| `OPEN_RATTLE_ENSURES` | `0`으로 설정 시 `Stop` 훅 `ensures` 검사 비활성화. |
| `OPEN_RATTLE_BYPASS` | `1`로 설정 시 1회성 긴급 우회. |
| `OPEN_RATTLE_STATE_DIR` | 세션 모드·서킷 브레이커 상태 디렉터리 재지정. |
| `OPEN_RATTLE_QUIET_STARTUP` | `1`/`true`/`yes`/`on` 시 시작 안내 숨김. |
| `OPEN_RATTLE_HIDE_STATUS` | `1`/`true`/`yes`/`on` 시 상태표시줄 배지 숨김. |

우선순위: 세션 오버라이드(`/open-rattle <mode>`) → `OPEN_RATTLE_DEFAULT_MODE` → `~/.config/open-rattle/config.json` → `full`.

</details>

<details>
<summary>메인테이너 워크플로 &amp; 구 v0.1.0 (Rust 바이너리)</summary>

런타임 의존성 0개. 7개 에디터 룰, 25+ 매니페스트, OpenClaw 스킬, 문서 링크, 고정 버전을 단일 정본(SSOT)에서 관리합니다:

```sh
npm run sync        # SSOT에서 파생 룰·미러·OpenClaw 스킬 재생성
npm run check       # check:rules, check:versions, check:manifests, check:docs, selftest
npm run check:docs  # 마크다운 상대 파일 링크·헤딩 앵커 검사
npm test            # Node 및 Pi extension 테스트 실행
npm run bump        # .version-bump.json 대상 버전 일괄 갱신
```

이전 단일 바이너리 Rust 구현은 git 태그 [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0)에 보존되어 있습니다.

</details>

---

**문서:** [설치 가이드](./INSTALL.md) · [에이전트 이식성 매트릭스](./docs/agent-portability.md) · [예제](./examples/README.md) · [위협 모델](./docs/threat-model.md) · [변경 이력](./CHANGELOG.md) · [기여 가이드](./.github/CONTRIBUTING.md) · [보안 정책](./.github/SECURITY.md)

**감사의 글:**
- **[`anthropics/rattle`](https://github.com/anthropics/rattle)** — 계약 철학(`requires`/`ensures`/`invariant`), 작은 TCB, 오픈 골 검증, 명시적 공리.
- **[`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail)** — 무바이너리 멀티 에이전트 배포 구조와 Windows/UTF-8 훅 경험.
- **[`obra/superpowers`](https://github.com/obra/superpowers)** — 합리화 방어, 캐시 안정 어댑터, Hermes/Pi/Muse 통합 패턴.
- **[`JuliusBrussee/caveman`](https://github.com/JuliusBrussee/caveman)** — 무드리프트 SSOT 거버넌스와 문서 링크 위생.

**라이선스:** Apache-2.0 — [LICENSE](./LICENSE), [CODE_OF_CONDUCT.md](./.github/CODE_OF_CONDUCT.md) 참고.
<sub>독립 오픈소스 프로젝트이며 Anthropic과 제휴·후원·승인 관계가 없습니다.</sub>
