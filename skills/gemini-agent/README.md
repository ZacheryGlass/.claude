# Gemini Agent Skill

Lets Claude delegate read-only tasks to Gemini through Google's Antigravity CLI (`agy`): offloading token-heavy work, getting a second opinion from a different model, or running with custom instructions.

## Overview

`scripts/gemini_interface.py` runs `agy -p` in headless mode and returns the agent's final response. Each run pins agy's `default` mode with `request-review` tool permissions (a per-run `--settings` override, never saved), so the agent reads files but its edits, shell commands, web and MCP calls are soft-denied. Without the override, `agy -p` starts in `auto` mode, which edits files and runs commands on its own.

## Prerequisites

- **Antigravity CLI**: on PATH and signed in once interactively (run `agy`). Verify with `agy --version`.
- **Python 3.x**: to run the bridge script (`python3`, or `py` on Windows).

## Usage

```bash
python3 scripts/gemini_interface.py --prompt "Review the architecture of the src/ folder" --cwd "."
python3 scripts/gemini_interface.py --prompt "Audit these logs" --system-md personas/security-expert.md --cwd "."
python3 scripts/gemini_interface.py --prompt "Explain this error" --context-file error.log --cwd "."
```

## Command Line Options

| Option | Description |
|--------|-------------|
| `--prompt` | The task or question (required). |
| `--system-md` | Markdown file prepended to the prompt as instructions. |
| `--context-file` | File the agent reads for context; added to the workspace if outside `--cwd`. |
| `--cwd` | Working directory, which is agy's workspace. |
| `--model` | Model slug from `agy models` (default: agy's configured model). |
| `--verbose` | Stream the response, tool calls and agy's diagnostics; otherwise only the final response. |

## File Structure

- `SKILL.md`: Skill definition and metadata for Claude.
- `README.md`: This file.
- `scripts/gemini_interface.py`: The bridge script that invokes `agy`.
