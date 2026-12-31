#!/usr/bin/env python3
"""Execute only the exact frozen, source-reviewed BBT replay steps.

The original YAML step bytes are retained, rather than replaced with a
reconstructed list. Every original step runs as a separate Bash process
with its exact body and original default or explicit shell flags.
"""
from pathlib import Path
import argparse
import hashlib
import os
import re
import subprocess
import tempfile

EXPECTED_SHA256 = "cde4fe7b5a21cab2e6c5db776891ca50aea0b6cea214f07b6dc72cf7abb4cc20"
EXPECTED_STEPS = 250
FROZEN = Path(__file__).resolve().with_name("frozen-replay-v1.txt")
MARKER = "      - name: "

def parse(raw: bytes):
    if hashlib.sha256(raw).hexdigest() != EXPECTED_SHA256:
        raise ValueError("Frozen replay byte digest mismatch")
    text = raw.decode("utf-8", errors="strict")
    if not text.startswith(MARKER) or "\r" in text or "${{" in text:
        raise ValueError("Unexpected replay syntax")
    segments = re.split(r"(?m)^      - name: ", text)
    if segments[0] != "" or len(segments) != EXPECTED_STEPS + 1:
        raise ValueError("Frozen replay count mismatch")
    steps = []
    for segment in segments[1:]:
        lines = segment.splitlines(keepends=True)
        name = lines.pop(0).rstrip("\n")
        if not name or any(ord(c) < 32 for c in name):
            raise ValueError("Invalid name")
        shell = "default"
        if lines and lines[0] == "        shell: bash\n":
            shell = "bash"
            lines.pop(0)
        if not lines or lines.pop(0) != "        run: |\n":
            raise ValueError("Unexpected replay step header")
        if any(not line.startswith("          ") and line.strip() for line in lines):
            raise ValueError("Unexpected replay step indentation")
        body = "".join(line[10:] if line.startswith("          ") else "\n" for line in lines).rstrip("\n") + "\n"
        if not body.strip():
            raise ValueError("Empty replay step")
        steps.append((name, shell, body))
    if len({name for name, _, _ in steps}) != EXPECTED_STEPS:
        raise ValueError("Repeated step name")
    return steps

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["verify", "run"])
    args = parser.parse_args()
    steps = parse(FROZEN.read_bytes())
    print(f"Frozen replay SHA-256 {EXPECTED_SHA256}; {len(steps)} exact original Bash steps.", flush=True)
    if args.mode == "verify":
        return
    # No caller-supplied script path, no network, no external instructions.
    # The reviewed replay requires this isolated runner workspace and temp.
    workspace = Path(os.environ["GITHUB_WORKSPACE"]).resolve()
    if Path.cwd().resolve() != workspace:
        raise ValueError("Unexpected checkout working directory")
    runner_temp = Path(os.environ["RUNNER_TEMP"]).resolve()
    with tempfile.TemporaryDirectory(prefix="penchant-frozen-replay-", dir=runner_temp) as td:
        for i, (name, shell, body) in enumerate(steps, 1):
            path = Path(td) / f"{i:04}.sh"
            path.write_text(body, encoding="utf-8", newline="\n")
            command = ["bash", "--noprofile", "--norc", "-e", "-o", "pipefail"] if shell == "bash" else ["bash", "-e"]
            print(f"Replay {i:03}/{len(steps)}: {name}", flush=True)
            subprocess.run([*command, str(path)], cwd=workspace, check=True)
    print("All exact frozen replay steps completed. Source replay is not a device or deployment receipt.", flush=True)

if __name__ == "__main__":
    main()
