#!/usr/bin/env python3
"""WorktreeCreate hook: name worktrees and branches without the hash suffix."""
import json
import os
import re
import shutil
import subprocess
import sys

PREFIX = "feat"
LOG = os.path.expanduser("~/.claude/hooks/worktree_create.log")
# Generated names are a few words plus a hash (relaxed-newton-a1b2c3). Names a
# person or script chose, such as run-goals' goal-01-r123-fix-issue-123456,
# don't fit this shape and are kept as given: run-goals expects that path.
GENERATED = re.compile(r"^([a-z]+(?:-[a-z]+){1,3})-[0-9a-f]{6}$")


def git(cwd, *args, check=True):
    return subprocess.run(
        ["git", "-C", cwd, *args], check=check, capture_output=True, text=True
    )


def copy_included(root, dest):
    """Replicates .worktreeinclude, which Claude Code skips when a hook is set."""
    if not os.path.isfile(os.path.join(root, ".worktreeinclude")):
        return

    def ignored(flag):
        out = git(root, "ls-files", "-z", "--others", "--ignored", flag).stdout
        return set(filter(None, out.split("\0")))

    wanted = ignored("--exclude-from=.worktreeinclude") & ignored("--exclude-standard")
    for rel in wanted:
        if rel.startswith(".claude/worktrees/"):
            continue
        target = os.path.join(dest, rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copy2(os.path.join(root, rel), target, follow_symlinks=False)


def main():
    raw = sys.stdin.read()
    with open(LOG, "a") as log:
        log.write(raw.strip() + "\n")
    data = json.loads(raw)

    cwd = data.get("cwd") or os.getcwd()
    common = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir")
    root = os.path.dirname(common.stdout.strip())

    generated = GENERATED.match(data["name"])
    base = generated.group(1) if generated else data["name"]
    name, n = base, 1
    while True:
        path = os.path.join(root, ".claude", "worktrees", name)
        branch = f"{PREFIX}/{name}"
        ref = git(root, "show-ref", "--verify", "-q", f"refs/heads/{branch}", check=False)
        if not os.path.exists(path) and ref.returncode != 0:
            break
        n += 1
        name = f"{base}-{n}"

    git(cwd, "worktree", "add", "-b", branch, path, "HEAD")
    copy_included(root, path)
    print(path)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as err:
        sys.exit(err.stderr)
