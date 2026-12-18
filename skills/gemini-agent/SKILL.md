---
name: gemini-agent
description: >
  Delegate read-only tasks to Gemini through Google's Antigravity CLI (agy). Use when the user
  wants to offload token-heavy work to Gemini, get a second opinion from a different model, or run
  Gemini with a custom system prompt. Triggers include "use Gemini to review X", "ask Gemini to Y",
  "run Gemini on Z", "delegate to Gemini", "have Gemini check X", "ask Antigravity to X".
---

# Gemini Agent

Delegates tasks to the Antigravity CLI (`agy`) in headless mode using `gemini_interface.py` from this skill's `scripts/` folder.

**Prerequisite:** `agy` on PATH and signed in once interactively (run `agy`). Install: `curl -fsSL https://antigravity.google/cli/install.sh | bash` (Windows: `install.ps1`). On Windows, run the script with `py` instead of `python3`.

**Read-only:** the agent reads files under `--cwd`, but its file edits, shell commands, web and MCP calls are refused unless the user's own agy `permissions.allow` rules grant them. Don't delegate work that needs it to run tests or change files.

## Basic usage

```bash
python3 ~/.claude/skills/gemini-agent/scripts/gemini_interface.py \
  --prompt "<task prompt>" \
  --cwd "$(pwd)"
```

## With a system prompt file

Pass any markdown file as a persona/role. YAML frontmatter is stripped automatically.

```bash
python3 ~/.claude/skills/gemini-agent/scripts/gemini_interface.py \
  --prompt "<task prompt>" \
  --system-md /path/to/persona.md \
  --cwd "$(pwd)"
```

## With a context file

To have the agent read a large existing file, pass it with `--context-file`. The agent gets its path and reads it itself; a file outside `--cwd` is added to the workspace.

```bash
python3 ~/.claude/skills/gemini-agent/scripts/gemini_interface.py \
  --prompt "Review this file for security vulnerabilities." \
  --context-file src/auth/login.py \
  --cwd "$(pwd)"
```

*Note: For short context or summaries (a few sentences), do not create a temp file. Just include the context directly inside your `--prompt` string!*

## Options

| Flag | Default | Description |
|------|---------|-------------|
| `--prompt` | required | Task prompt |
| `--system-md` | none | Markdown file prepended as instructions |
| `--context-file` | none | File the agent reads for context |
| `--cwd` | current dir | Working directory (agy's workspace) |
| `--model` | agy's configured model | Model slug; `agy models` lists them (e.g. `gemini-4-neon-high`) |
| `--verbose` | off | Stream the response, tool calls and agy diagnostics; default is final response only |

Exits non-zero with `[agy <STATUS>: <error>]` on stderr when the run fails (not signed in, unknown model, timeout).

## Running in background (parallel with other work)

```bash
# Launch as a background task so Claude can continue working in parallel
Bash("python3 ~/.claude/skills/gemini-agent/scripts/gemini_interface.py --prompt '...' --cwd $(pwd)", run_in_background=true)
```

## Constructing good prompts

The agent has no conversation context. Include everything it needs:
- Which files or components to examine
- What specifically to look for
- What format to return (e.g., "list issues with file:line references")
