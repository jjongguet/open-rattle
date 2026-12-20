# open-rattle

AI 코딩 에이전트를 위한 단일 Rust 바이너리 결정론적 `requires`/`ensures` 계약 문지기.

> **면책 고지:** `open-rattle`은 Anthropic의 Rattle(`requires`/`ensures` 계약 사상)과 Ponytail의 원클릭 멀티 에이전트 배포 UX에서 영감을 받은 독립 오픈소스 프로젝트(Apache-2.0)입니다. **Anthropic과 아무런 제휴·후원·보증 관계가 없습니다.**

[English Documentation (README.md)](./README.md)

## Rattle vs Ponytail vs `open-rattle`

| 항목 | Anthropic Rattle | Ponytail | `open-rattle` |
| --- | --- | --- | --- |
| 핵심 목적 | 컴파일 타임 증명을 갖춘 의존 타입 시스템 언어 | 토큰 절약 코딩 규율·스킬 팩 | 런타임 결정론 `requires`/`ensures` 훅 게이트 |
| 런타임 | 컴파일러 + 증명 보조기 | Node.js 훅 + 프롬프트/스킬 | **Rust 단일 바이너리** (`<6 MB`, `<10 ms`) |
| 강제 수준 | 컴파일 타임 증명 | 프롬프트/스킬 가이드 | **하드 훅 차단** + 서킷 브레이커 |
| 지원 에이전트 | 스킬/문서 | Claude Code 플러그인 중심 | **네이티브 9종** + 훅 미지원 에이전트 `wrap` |
| 기존 설정 보존 | 해당 없음 | 플러그인 설치 | **100% 보존** (동일 그룹 내 타 핸들러 유지) |
| 라이선스 | 리서치 프리뷰 | 오픈소스 | Apache-2.0 |

## 10초 설치

```sh
# macOS (arm64/x64) 및 Linux (x64/arm64) SHA-256 검증 자동 설치
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | sh

# 또는 소스 빌드 설치
cargo install --git https://github.com/jjongguet/open-rattle

# 프로젝트 초기화 및 훅 연결
open-rattle init --mode standard
open-rattle install --agent auto --scope project
open-rattle doctor
```

## 지원 에이전트 9종 (+ `wrap`)

- `claude` (Claude Code) — `.claude/settings.json` / `~/.claude/settings.json`
- `codex` (OpenAI Codex CLI) — `.codex/hooks.json` / `~/.codex/hooks.json`
- `agy` (Antigravity) — `.agents/hooks.json` / `~/.gemini/config/hooks.json`
- `opencode` (OpenCode) — `.opencode/plugins/open-rattle.ts` / `~/.config/opencode/plugins/open-rattle.ts`
- `omo` (Oh-My-OpenCode) — `.opencode/plugins/open-rattle-omo.ts` / `~/.config/opencode/plugins/open-rattle-omo.ts`
- `cursor` (Cursor) — `.cursor/hooks.json` / `~/.cursor/hooks.json`
- `gemini` (Gemini CLI) — `.gemini/settings.json` / `~/.gemini/settings.json`
- `gjc` (Gajae Code) — `.gjc/hooks.json` / `~/.gjc/hooks.json`
- `universal` — `.rattle/hooks.json` / `~/.config/open-rattle/hooks.json`

훅을 지원하지 않는 DeepSeek CLI, Aider, Windsurf, Cline 등은 `open-rattle wrap -- <command...>` 및 [`skills/open-rattle/SKILL.md`](./skills/open-rattle/SKILL.md)로 동일하게 보호합니다.

## 주요 특징

- **오탐 방지 파서 (`requires`)**: 인용문·heredoc·`echo`/`rg`/`grep`/`git commit -m`/`gh pr create --body` 본문은 무시하고 실제 실행 세그먼트만 검사합니다.
- **보호 브랜치 & 워크트리 강제**: `rm -rf /|~|$HOME`, 보호 브랜치 force push, `gh pr merge --admin`, `.env`/`*.pem`/`*.key` 수정, 메인 체크아웃 직접 수정/커밋을 차단합니다(`.worktrees/`, `pull --ff-only`, `fetch`, `status`/`diff`/`log`, `branch -d/-D`, `/tmp` 허용).
- **서킷 브레이커 & 재검증 (`ensures`)**: 연속 3회 차단 또는 동일 메시지 해시 2회 반복 시 자동 탈출합니다. `status = "done"`/`"closed"`에서도 `[[ensures]]`와 `.rattle/contract.json`을 직접 재실행하며, `status = "blocked"`만 예외 처리합니다.
- **항상 Fail-Open**: 빈 stdin, 손상된 JSON, 내부 파싱 오류는 항상 `{}`와 종료 코드 `0`으로 반환해 에이전트 루프를 멈추지 않습니다.
- **스코어보드**: `open-rattle stats [--json]`으로 `.rattle/receipts.jsonl`과 `~/.local/state/open-rattle/receipts.jsonl`을 중복 제거해 집계합니다.

## 서브커맨드 9개

- `open-rattle init [--mode lite|standard|strict] [--force]`
- `open-rattle install [--agent <list>|auto|all] [--scope project|global] [--binary <path>]`
- `open-rattle uninstall [--agent <list>|all] [--scope project|global]`
- `open-rattle doctor [--json]`
- `open-rattle mode [lite|standard|strict|off]`
- `open-rattle check [--json]`
- `open-rattle stats [--json]`
- `open-rattle hook <agent> <pre-tool|stop> [--exit-on-deny]`
- `open-rattle wrap -- <command...>`

## 라이선스

Apache-2.0 — [LICENSE](./LICENSE) 참고.
