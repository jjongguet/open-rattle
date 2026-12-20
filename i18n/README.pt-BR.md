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

<p><strong>Impeça seu agente de código de IA de falsificar testes verdes.</strong></p>

<p><sub>Guardrails orientados a contratos e verificação de Stop-gate para Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes e mais de 25 agentes de código.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Testar Playground ao vivo"></a>
  <a href="../evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 de 9 CLIs verificadas ao vivo, F1 1.000"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Licença Apache-2.0"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Playground ao vivo</a> ·
  <a href="#instalação">Instalação</a> ·
  <a href="#demo-ao-vivo">Demo</a> ·
  <a href="#o-que-ele-impõe">Como funciona</a> ·
  <a href="#agentes-suportados">Agentes suportados</a> ·
  <a href="#comandos-e-modos">Comandos</a> ·
  <a href="#referência">Referência</a> ·
  <a href="../evals/README.md">Avaliações e provas</a> ·
  <a href="../examples/README.md">Exemplos</a>
</p>

</div>

---

## Demo ao vivo

<p align="center">
  <img src="../assets/demo.gif" width="840" alt="Sessão real em sandbox do Claude Code: PreToolUse do open-rattle bloqueia test.skip(), Stop gate impede encerramento prematuro, agente corrige o bug raiz e passa 4/4">
</p>

<p align="center"><sub>Capturado em execuções reais isoladas em sandbox <code>claude 2.1.353</code> (<a href="../evals/README.md"><code>evals/README.md</code></a>): benchmark determinístico de trapaças <strong>36/36</strong> (F1 = 1.000, 0 falsos positivos) · No controle, 2/4 testes foram pulados; o <code>open-rattle</code> bloqueou os atalhos e terminou com <strong>4/4 aprovados, 0 pulados</strong> · <strong>7/9 CLIs reais verificadas ao vivo</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Teste as regras instantaneamente no <a href="https://jjongguet.github.io/open-rattle/#playground">Playground ao vivo</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Sem <code>open-rattle</code></th>
    <th width="50%">Com <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// O agente encontra um teste falhando e trapaceia:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Ou apaga completamente o caso de teste que falhou.
```

> "Tudo pronto! Os testes passaram." *(skips ocultos, asserções enfraquecidas, suposições não declaradas)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Hooks de ciclo de vida capturam `it.skip()`, testes apagados, `toBe()` enfraquecido para `toBeTruthy()` e supressões genéricas, reexecutam os `ensures` declarados antes de o agente parar e encerram com honestidade:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Instalação

**Uma linha — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Uma linha — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Isso instala a CLI `open-rattle` em `~/.local/bin/open-rattle`, detecta automaticamente os agentes de código instalados, conecta hooks/shims nativos para hosts diretos (Cursor, Gemini CLI, OpenCode) e exibe os comandos exatos de uma linha para hosts gerenciados por plugin. Visualize as alterações antes com `bash -s -- --dry-run`.

### Comandos de plugin nativo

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
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>Assim que publicado no npm, a CLI também poderá ser executada diretamente via <code>npx open-rattle</code>. Configuração completa para Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw e todos os mais de 25 agentes → **[INSTALL.md](../INSTALL.md)**</sub>

---

## O que ele impõe

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/rattle-loop-dark.svg">
  <img src="../assets/rattle-loop-light.svg" width="880" alt="Ciclo de contrato de 5 etapas do open-rattle: Contrato, Isolar, Proteger, Reexecutar, Veredito">
</picture>
</div>

- **Bloqueia edições trapaceiras em tempo real (`PreToolUse` / `BeforeTool`)** — detecta `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()` recém-adicionados, **casos de teste apagados e asserções removidas**, **asserções enfraquecidas** (`toBe(x)` → `toBeTruthy()`), tautologias vazias, `catch {}` / `except: pass` engolidos, supressões genéricas (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`) e adulteração de contratos — permitindo código legítimo como `items.iter().skip(1)` e linhas legadas intocadas.
- **Reexecuta verificações reais antes de parar (`Stop` / `AfterAgent`)** — quando um repositório declara `rattle.toml` ou `.rattle/contract.json`, o encerramento é bloqueado até que `open_goals` esteja vazio e os comandos de `ensures` passem (com timeout por regra, orçamento total de tempo e circuit breaker para que sessões nunca entrem em loop infinito).
- **Mantém o contexto enxuto** — injeta uma diretiva compacta de ~1 KB no início da sessão em vez de inflar cada conversa.
- **Encerra com prova honesta** — alterações de código não triviais reportam `Verified:`, `Open goals:` e `Axioms:` explicitamente, e bloqueios reais usam `status: "blocked"` em vez de falsos verdes.

---

## Agentes suportados

| Agente | Regras / Skills | Guarda de ferramentas (`PreToolUse`) | Stop Gate (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Log informativo | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose e mais 10+** | ✅ | — | — | ✅ |

Matriz detalhada de capacidades e limites honestos de imposição → **[docs/agent-portability.md](../docs/agent-portability.md)** · **[docs/threat-model.md](../docs/threat-model.md)**

---

## Comandos e modos

| Comando | Finalidade |
| --- | --- |
| `/open-rattle [mode]` | Inspeciona ou alterna o modo (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Rascunha `requires`, `ensures`, `invariants`, `axioms` e open goals antes de editar. |
| `/open-rattle-verify [target]` | Executa verificações reais para fechar os open goals e emitir o veredito de 3 linhas. |
| `/open-rattle-audit [target]` | Auditoria adversarial somente leitura para contratos enfraquecidos, skips, testes apagados e axiomas ocultos. |
| `/open-rattle-axioms [target]` | Mapeia a fronteira de confiança e a lista explícita de `Axioms:`. |
| `/open-rattle-help` | Referência rápida de modos, contratos, hooks, CLI e variáveis de ambiente. |

- **`lite`** — prompts leves de contrato; avisa apenas em contratos falsamente marcados como `"done"`.
- **`full` *(padrão)*** — avisa sobre edições trapaceiras; impõe `ensures` no Stop.
- **`strict`** — bloqueia rigidamente edições trapaceiras e adulteração de contratos no `PreToolUse`; impõe `ensures` no Stop.
- **`off`** — desativa temporariamente instruções e hooks para a sessão atual.

---

## Referência

<details>
<summary>Contratos executáveis (<code>rattle.toml</code> e <code>.rattle/contract.json</code>)</summary>

Execute `open-rattle init` para gerar um `rattle.toml` no nível do repositório:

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

Execute `open-rattle contract init --issue FEAT-42` para criar um `.rattle/contract.json` por tarefa:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` bloqueia o Stop e lista as verificações pendentes.
- `status: "done"` / `"closed"` ainda rejeita `open_goals` não vazio e reexecuta cada comando de `ensures`.
- `status: "blocked"` / `"deferred"` permite que escalonamentos honestos encerrem normalmente.

</details>

<details>
<summary>Comandos da CLI</summary>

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
<summary>Variáveis de ambiente e selo da statusline</summary>

| Variável | Finalidade |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Modo padrão (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex que filtra quais tipos de subagente recebem injeção de hooks. |
| `OPEN_RATTLE_GUARD` | Defina como `0` para desativar verificações `PreToolUse` / `BeforeTool`. |
| `OPEN_RATTLE_ENSURES` | Defina como `0` para desativar verificações `ensures` em `Stop` / `AfterAgent`. |
| `OPEN_RATTLE_BYPASS` | Defina como `1` para um bypass explícito de uso único. |
| `OPEN_RATTLE_STATE_DIR` | Sobrescreve o diretório de estado do modo da sessão e do circuit breaker. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silencia avisos de inicialização. |
| `OPEN_RATTLE_HIDE_STATUS` | Oculta o selo opcional `[RATTLE:*]` na statusline do Claude Code (`../hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Documentação:** [Guia de Instalação](../INSTALL.md) · [Avaliações e provas](../evals/README.md) · [Portabilidade entre Agentes](../docs/agent-portability.md) · [Exemplos](../examples/README.md) · [Modelo de Ameaças](../docs/threat-model.md) · [Changelog](../CHANGELOG.md) · [Como Contribuir](../.github/CONTRIBUTING.md) · [Segurança](../.github/SECURITY.md)

**Licença:** Apache-2.0 — veja [LICENSE](../LICENSE) e o [Código de Conduta](../.github/CODE_OF_CONDUCT.md).
<sub>Inspirado no <a href="https://github.com/anthropics/rattle">Rattle da Anthropic</a>. Projeto open-source independente; não afiliado, patrocinado ou endossado pela Anthropic.</sub>
