import argparse, hashlib, json, pathlib, subprocess
def sha(b):
    return hashlib.sha256(b).hexdigest()
p = argparse.ArgumentParser()
p.add_argument("--sha256", required=True)
p.add_argument("--count", type=int, required=True)
p.add_argument("--manifest", type=pathlib.Path, default=pathlib.Path(__file__).with_name("late-verified-steps.json"))
args = p.parse_args()
raw = args.manifest.read_bytes()
assert sha(raw) == args.sha256, "Replay manifest digest mismatch"
steps = json.loads(raw)
assert isinstance(steps, list) and len(steps) == args.count
names = set()
for step in steps:
    assert set(step) == {"name", "body", "sha256"}
    name, body = step["name"], step["body"]
    assert isinstance(name, str) and name and name not in names and "\n" not in name
    names.add(name)
    assert isinstance(body, str) and sha(body.encode()) == step["sha256"]
    assert not any(token in body for token in ("${{", "GITHUB_ENV", "GITHUB_PATH", "GITHUB_OUTPUT", "GITHUB_STATE", "GITHUB_STEP_SUMMARY"))
    subprocess.run(["bash", "--noprofile", "--norc", "-n"], input=body, text=True, check=True)
for step in steps:
    print("Replay: " + step["name"], flush=True)
    subprocess.run(["bash", "--noprofile", "--norc", "-e", "-o", "pipefail", "-c", step["body"]], check=True)
print(f"Replayed {len(steps)} exact subsequent overlay shell bodies, in order.", flush=True)
