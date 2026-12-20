<p align="center">
  <a href="../README.md">English</a> |
  <a href="./README.ko.md">한국어</a> |
  <a href="./README.ja.md">日本語</a> |
  <a href="./README.zh-CN.md">简体中文</a> |
  <a href="./README.es.md">Español</a> |
  <a href="./README.fr.md">Français</a> |
  <a href="./README.de.md">Deutsch</a> |
  <strong>Português (Brasil)</strong> |
  <a href="./README.ru.md">Русский</a> |
  <a href="./README.it.md">Italiano</a>
</p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg">
  <img src="../assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Hooks de verificação orientados a contratos para agentes de código de IA.</strong></p>

<p><sub>Inspirado no <a href="https://github.com/anthropics/rattle">Rattle da Anthropic</a>. Diferente do <code>anthropics/rattle</code> (um assistente de provas com tipos dependentes e compilador em prévia de pesquisa), o <code>open-rattle</code> é um plugin leve de hooks/CLI sem dependências npm para agentes de código do dia a dia. Ele <strong>não</strong> é um verificador formal de provas e <strong>não</strong> é um sandbox.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Testar Playground ao vivo"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licença Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground ao vivo</a> ·
  <a href="#o-que-impõe-vs-o-que-não-faz">Limites</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#instalação">Instalação</a> ·
  <a href="#agentes-suportados">Agentes suportados</a> ·
  <a href="#comandos-e-modos">Comandos</a> ·
  <a href="#referência">Referência</a> ·
  <a href="../evals/README.md">Avaliações</a> ·
  <a href="../examples/README.md">Exemplos</a>
</p>

</div>

---

## O que impõe vs. o que não faz

| O que impõe | O que NÃO faz |
| --- | --- |
| Analisa a saída real de runners de teste (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test`) e falha se `skipped > 0` ou `todo > 0` mesmo com saída `0` (além de checagem opcional via `.rattle/baseline.json`). | Provas matemáticas ou formais de correção do programa. |
| Gate de git-diff em `Stop` e `audit` para `immutable_tests` / `immutable_paths` e arquivos de teste apagados. | Sandboxing de SO ou interceptação de syscalls/rede. |
| Bloqueia `status: "done"` / `"closed"` quando `checks` não foram atendidos ou `open_goals` não está vazio, e detecta adulteração de `rattle.toml` / `.rattle/contract.json`. | Capturar todo bug semântico ou valor de retorno hardcoded. |
| Guarda `PreToolUse` anti-trapaça best-effort (`full` **avisa** por padrão; `strict` **bloqueia**). | Impedir um usuário shell privilegiado de definir variáveis de bypass (`status: "blocked"` é cooperativo; o circuit breaker de `Stop` abre após 3 bloqueios consecutivos). |

---

## Demo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Sessão isolada em sandbox do Claude Code: PreToolUse do open-rattle bloqueia test.skip(), Stop gate impede encerramento prematuro e o agente corrige o bug passando 4/4">
</p>

<p align="center"><sub>Gravado em uma sessão isolada em sandbox do Claude Code (detalhes em <a href="../evals/README.md"><code>evals/README.md</code></a>): o <code>PreToolUse</code> em modo <code>strict</code> bloqueou <code>test.skip()</code>, e o gate <code>Stop</code> impediu a conclusão até os testes passarem 4/4 com 0 pulados. Teste trechos no <a href="https://jjongguet.github.io/open-rattle/#playground">Playground ao vivo</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Sem guardrails</th>
    <th width="50%">Com <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// O agente encontra um teste falhando e pula ou enfraquece:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Ou apaga o arquivo de teste falhando por completo.
```

> "Tudo pronto! Os testes passaram." *(skips ocultos, asserções enfraquecidas, suposições não declaradas)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

O `PreToolUse` sinaliza ou bloqueia atalhos comuns, `Stop` / `audit` analisa a saída real dos testes e verifica `immutable_tests`, e o fechamento reporta:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Instalação

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Instala a CLI `open-rattle` em `~/.local/bin/open-rattle`, detecta agentes instalados, conecta hooks/shims diretos (Cursor, Gemini CLI, OpenCode) e imprime comandos para hosts gerenciados por plugin. Visualize antes com `bash -s -- --dry-run`.

### Comandos de plugin nativo e hosts

```bash
# Claude Code (dentro da sessão)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI e Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — instalação por diretório local
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (após instalar a CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (auditoria de diff de PR — zero dependências extras)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Ainda não publicado no npm — use o instalador, marketplace ou os comandos <code>git clone</code> acima. Configuração completa → <a href="../INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## Como funciona

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Ciclo de contrato de 5 etapas do open-rattle: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Guarda `PreToolUse` / `BeforeTool` best-effort** — detecta novos `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, testes e asserções removidos, asserções enfraquecidas (`toBe(x)` → `toBeTruthy()`), tautologias, `catch {}` / `except: pass`, supressões genéricas (`@ts-ignore`, `@ts-nocheck`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), mocks relativos explícitos (`jest.mock`/`vi.mock`/`mock.module`) e adulteração de contratos — permitindo `items.iter().skip(1)` e linhas legadas intocadas. Avisa em `full` (padrão); bloqueia em `strict`.
- **Verdade em runtime e gate `Stop`** — quando há `rattle.toml` ou `.rattle/contract.json`, `Stop` / `audit` bloqueia até `open_goals` esvaziar, `immutable_tests` / `immutable_paths` estarem limpos no git diff e os comandos `ensures` passarem sem `skipped` / `todo` inesperados (além de `.rattle/baseline.json` opcional). Timeouts por regra, orçamento total (`20s` padrão) e circuit breaker de 3 bloqueios evitam loops infinitos.
- **Contexto compacto** — injeta ~1 KB de instruções no início da sessão em vez de inflar cada conversa.
- **Veredito honesto** — mudanças não triviais reportam `Verified:`, `Open goals:` e `Axioms:`, e bloqueios reais usam `status: "blocked"` ou `"deferred"`.

---

## Agentes suportados

Os níveis separam claramente o que foi verificado ao vivo, o que está conectado e o que fornece apenas regras/metadados.

### Nível 1 — Hooks de ciclo de vida verificados ao vivo (7)

| Agente | Guarda de ferramentas | Gate Stop / verificação | Notas |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Plugin + selo opcional `[RATTLE:*]` (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Suporta `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | `hooks.json` na raiz + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Log informativo não bloqueante `session.idle`; shim via `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Guarda e gate Stop em Python stdlib puro (sem Node.js). |
| **GitHub Copilot CLI** | `preToolUse` | — | Apenas PreToolUse; sem hook Stop. |
| **Pi / OmO 5.1** | `tool_call` | — | `/open-rattle-check` manual; sem hook Stop automático. |

### Nível 2 — Adaptadores conectados, restritos por auth ou não verificados ao vivo (3)

| Agente | Adaptador de hook | Status |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Conectado; requer auth em execuções sandbox locais. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Conectado; requer auth em execuções sandbox locais. |
| **Qoder** | `UserPromptSubmit`, injeção em subagentes (`hooks/qoder-hooks.json`) | Conectado; não verificado ao vivo. |

### Nível 3 — Apenas regras / skills / metadados portáteis

Sem hooks de runtime; combine com `open-rattle audit` / `open-rattle check` localmente ou em CI: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI** e **DeepSeek Harness (`dsh`)**.

Matriz detalhada e limites reais → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Comandos e modos

| Comando | Finalidade |
| --- | --- |
| `/open-rattle [mode]` | Inspeciona ou alterna o modo (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Rascunha `requires`, `ensures`, `invariants`, `axioms` e open goals antes de editar. |
| `/open-rattle-verify [target]` | Executa verificações reais para fechar os open goals e emitir o veredito de 3 linhas. |
| `/open-rattle-audit [target]` | Auditoria adversarial somente leitura para contratos enfraquecidos, skips, testes apagados e axiomas ocultos. |
| `/open-rattle-axioms [target]` | Mapeia a fronteira de confiança e a lista explícita de `Axioms:`. |
| `/open-rattle-help` | Referência rápida de modos, contratos, hooks, CLI e variáveis de ambiente. |

- **`lite`** — prompts leves; avisa sobre qualquer achado de integridade de contrato.
- **`full` *(padrão)*** — avisa sobre edições trapaceiras; impõe `ensures` e verdade dos testes no `Stop`.
- **`strict`** — bloqueia edições trapaceiras e adulteração no `PreToolUse`; impõe `ensures` e verdade dos testes no `Stop`.
- **`off`** — desativa temporariamente instruções e hooks para a sessão atual.

---

## Referência

<details>
<summary>Contratos executáveis (<code>rattle.toml</code> e <code>.rattle/contract.json</code>)</summary>

Execute `open-rattle init` para gerar `rattle.toml`:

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

Execute `open-rattle contract init --issue FEAT-42` para `.rattle/contract.json`:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` bloqueia o `Stop` e lista as verificações pendentes.
- `status: "done"` / `"closed"` rejeita `open_goals` não vazios, verifica git diff (`immutable_tests` / `immutable_paths`) e reexecuta cada comando `ensures` (com análise de saída de testes e `.rattle/baseline.json` opcional).
- `status: "blocked"` / `"deferred"` permite saídas cooperativas em escalonamentos honestos.

</details>

<details>
<summary>Comandos da CLI</summary>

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
<summary>Variáveis de ambiente e selo da statusline</summary>

| Variável | Finalidade |
| --- | --- |
| `OPEN_RATTLE_MODE` | Sobrescreve o modo ativo para a invocação atual do hook. |
| `OPEN_RATTLE_DEFAULT_MODE` | Modo padrão (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex que filtra quais tipos de subagente recebem hooks. |
| `OPEN_RATTLE_GUARD` | Defina `0` para desativar `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Defina `0` para desativar `ensures` em `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Defina `1` para bypass explícito do operador. |
| `OPEN_RATTLE_STATE_DIR` | Sobrescreve o diretório de estado da sessão e do circuit breaker. |
| `OPEN_RATTLE_BIN_DIR` | Sobrescreve o diretório de instalação da CLI. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silencia avisos de inicialização. |
| `OPEN_RATTLE_HIDE_STATUS` | Oculta o selo opcional `[RATTLE:*]` no Claude Code (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Documentação:** [Guia de Instalação](../INSTALL.md) · [Avaliações](../evals/README.md) · [Portabilidade entre Agentes](../docs/agent-portability.md) · [Exemplos](../examples/README.md) · [Modelo de Ameaças](../docs/threat-model.md) · [Changelog](../CHANGELOG.md) · [Como Contribuir](../.github/CONTRIBUTING.md) · [Segurança](../.github/SECURITY.md)

**Licença:** Apache-2.0 — veja [LICENSE](../LICENSE) e o [Código de Conduta](../.github/CODE_OF_CONDUCT.md).
<sub>Inspirado no <a href="https://github.com/anthropics/rattle">Rattle da Anthropic</a>. Projeto open-source independente; não afiliado, patrocinado ou endossado pela Anthropic.</sub>
