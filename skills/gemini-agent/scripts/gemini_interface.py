"""Delegate a read-only task to Gemini through the Antigravity CLI (agy) in headless mode.

agy -p starts in auto mode where available, which edits workspace files and runs
commands without asking. This script pins default mode with request-review tool
permissions for the run instead (never saved), so the agent reads files while its
edits, shell commands, web and MCP calls are soft-denied, unless the user's own
agy permissions.allow rules grant them.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import threading

READ_ONLY_SETTINGS = json.dumps({"agentMode": "", "toolPermission": "request-review"})


def find_agy():
    path = shutil.which("agy")  # finds agy.exe through PATHEXT on Windows
    if not path:
        sys.exit("Antigravity CLI (agy) not found on PATH: install it from "
                 "https://antigravity.google/cli and sign in once by running `agy`")
    return path


def read_instructions(path):
    with open(path, "r", encoding="utf-8") as f:
        content = f.read()
    if content.startswith("---"):  # strip YAML frontmatter
        parts = content.split("---", 2)
        return parts[2].strip() if len(parts) >= 3 else content
    return content.strip()


def inside(path, root):
    try:
        return os.path.commonpath([path, root]) == root
    except ValueError:  # different drives on Windows
        return False


def describe_tool(step):
    info = step.get("tool_info") or {}
    params = json.dumps(info.get("parameters") or {}, ensure_ascii=False)
    return f"[tool] {step.get('tool_name') or info.get('name', '?')} {params[:300]}"


def main():
    # Windows consoles default to cp1252, which can't print the emoji agy may emit
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="Delegate a read-only task to the Antigravity CLI (agy)")
    parser.add_argument("--prompt", required=True, help="The task prompt")
    parser.add_argument("--system-md", help="Markdown file prepended to the prompt as instructions")
    parser.add_argument("--context-file", help="File the agent should read for context")
    parser.add_argument("--cwd", help="Working directory (agy's workspace); default: current directory")
    parser.add_argument("--model", help="Model slug (`agy models` lists them); default: agy's configured model")
    parser.add_argument("--verbose", action="store_true",
                        help="Stream the response, tool calls and agy's diagnostics (default: final response only)")
    args = parser.parse_args()

    cwd = os.path.abspath(args.cwd or os.getcwd())
    full_prompt = args.prompt
    if args.system_md and os.path.exists(args.system_md):
        full_prompt = f"{read_instructions(args.system_md)}\n\n---\n\n{args.prompt}"

    cmd = [find_agy(), "--output-format", "stream-json", "--settings", READ_ONLY_SETTINGS,
           "--disable-slash-commands"]
    if args.model:
        cmd += ["--model", args.model]
    if args.context_file:
        # agy reads the file itself; one outside the workspace must be added to it
        context_path = os.path.abspath(args.context_file)
        full_prompt += f"\n\nRead this file for context: {context_path}"
        if not inside(context_path, cwd):
            cmd += ["--add-dir", os.path.dirname(context_path)]
    cmd += ["-p", full_prompt]

    process = subprocess.Popen(
        cmd,
        cwd=cwd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )

    diagnostics = []

    def drain_stderr():
        for line in process.stderr:
            if args.verbose:
                print(line, end="", file=sys.stderr, flush=True)
            else:
                diagnostics.append(line)

    reader = threading.Thread(target=drain_stderr, daemon=True)
    reader.start()

    result, streamed = None, ""
    for line in process.stdout:
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if not isinstance(event, dict):
            continue
        if event.get("event") == "result":
            result = event.get("result") or {}
        elif args.verbose and event.get("event") == "step_update":
            step = event.get("step_update") or {}
            if step.get("step_type") == "agent_response" and step.get("text_delta"):
                streamed += step["text_delta"]
                print(step["text_delta"], end="", flush=True)
            elif step.get("step_type") == "tool" and step.get("state") == "DONE":
                print(describe_tool(step), file=sys.stderr, flush=True)

    process.wait()
    reader.join()

    result = result or {}
    response = result.get("response") or ""
    if not streamed and response:
        print(response, end="")
        streamed = response
    if streamed and not streamed.endswith("\n"):
        print()

    if result.get("status") == "SUCCESS":
        sys.exit(0)
    error = result.get("error") or f"agy exited with code {process.returncode} without a result"
    print(f"[agy {result.get('status') or 'error'}: {error}]", file=sys.stderr)
    if diagnostics:
        print("".join(diagnostics[-20:]), end="", file=sys.stderr)
    sys.exit(process.returncode or 1)


if __name__ == "__main__":
    main()
