#!/usr/bin/env python3
"""Replay the exact reviewed legacy Actions shell steps, each in its own shell.

No manifest content is executed until the entire ordered index, every chunk,
and every script digest checks against the pinned workflow receipt.
"""
from __future__ import annotations
import argparse, hashlib, json, pathlib, re, subprocess, tempfile

def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def require(ok: bool, message: str) -> None:
    if not ok:
        raise ValueError(message)

def verify(root: pathlib.Path, expected: str, count: int) -> list[dict]:
    directory=root/"bbt-ci/replay"
    index_file=directory/"index.json"
    index_bytes=index_file.read_bytes()
    require(sha(index_bytes)==expected,"Replay index digest mismatch")
    index=json.loads(index_bytes)
    require(index["schema"]=="penchant-exact-overlay-replay-v1" and index["totalSteps"]==count,"Replay step count mismatch")
    records=[]
    for i,chunk in enumerate(index["chunks"],1):
        name=f"bbt-ci/replay/{i:04d}.json"
        require(chunk["file"]==name,"Non-sequential replay chunk")
        path=root/name
        require(path.resolve().is_relative_to(directory.resolve()),"Replay path escaped")
        data=path.read_bytes()
        require(sha(data)==chunk["sha256"],f"Replay chunk digest mismatch: {i}")
        rows=json.loads(data)
        require(isinstance(rows,list) and len(rows)==chunk["count"] and 0<len(rows)<=20,"Replay chunk count mismatch")
        records.extend(rows)
    require(len(records)==count,"Incomplete replay")
    for n,row in enumerate(records,1):
        require(row["sequence"]==n and row["shell"] in ("default","bash"),"Replay order or shell mismatch")
        require(isinstance(row["name"],str) and isinstance(row["script"],str),"Invalid replay entry")
        require(sha(row["script"].encode())==row["scriptSha256"],f"Replay script digest mismatch: {n}")
    fields=[{k:r[k] for k in ("sequence","name","shell","scriptSha256")} for r in records]
    fingerprint=sha(json.dumps(fields,ensure_ascii=False,separators=(",",":")).encode())
    require(fingerprint==index["orderedFingerprint"],"Ordered replay fingerprint mismatch")
    print(f"Verified {count} exact original shell bodies, ordered fingerprint {fingerprint}.",flush=True)
    return records

def main() -> None:
    parser=argparse.ArgumentParser()
    parser.add_argument("--sha256",required=True);parser.add_argument("--count",required=True,type=int)
    parser.add_argument("--verify-only",action="store_true")
    a=parser.parse_args()
    require(re.fullmatch(r"[0-9a-f]{64}",a.sha256) is not None and a.count>0,"Invalid pinned replay receipt")
    root=pathlib.Path.cwd().resolve()
    records=verify(root,a.sha256,a.count)
    with tempfile.TemporaryDirectory(prefix="penchant-replay-") as work:
        for row in records:
            path=pathlib.Path(work)/f"{row['sequence']:04d}.sh"
            path.write_bytes(row["script"].encode())
            # Actions default Linux uses bash -e; explicit shell bash used
            # --noprofile --norc -e -o pipefail. Preserve the old distinction.
            shell=["/usr/bin/bash","--noprofile","--norc","-e","-o","pipefail"] if row["shell"]=="bash" else ["/usr/bin/bash","-e"]
            if a.verify_only:
                subprocess.run([*shell,"-n",str(path)],cwd=root,check=True)
            else:
                print(f"[{row['sequence']}/{a.count}] {row['name']}",flush=True)
                subprocess.run([*shell,str(path)],cwd=root,check=True)
    print("All exact replay scripts syntax-checked." if a.verify_only else "All exact replay verification steps passed.",flush=True)

if __name__=="__main__":
    main()
