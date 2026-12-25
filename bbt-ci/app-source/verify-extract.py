#!/usr/bin/env python3
"""Verify and extract the selected exact offline app source; never contact a service."""
from pathlib import Path, PurePosixPath
import hashlib, io, json, sys, tarfile
base=Path(__file__).resolve().parent
target=Path(sys.argv[1]).resolve()
target.mkdir(parents=True,exist_ok=False)
m=json.loads((base/"manifest.json").read_text())
assert m["sourceSha"]=="87a4ab3c0f9c3bef7a8e27f64e24f87e5682909a"
chunks=sorted(base.glob("source-*"))
assert len(chunks)==23
archive=b"".join(p.read_bytes() for p in chunks)
assert len(archive)==6018912 and hashlib.sha256(archive).hexdigest()==m["archiveSha256"]=="5fd87732d7ba05a560a86ec8daf75ac76c65f1e49619f38c295cd3d287ae6113"
expected={r["path"]:r for r in m["files"]}
assert len(expected)==len(m["files"])==1512
seen=set()
with tarfile.open(fileobj=io.BytesIO(archive),mode="r:gz") as t:
    for item in t:
        path=PurePosixPath(item.name)
        assert item.isfile() and not path.is_absolute() and ".." not in path.parts
        assert not any(p.startswith(".env") or p in {".git","%AppData%"} for p in path.parts)
        assert item.name in expected and item.name not in seen
        row=expected[item.name]
        b=t.extractfile(item).read()
        assert len(b)==row["size"] and hashlib.sha256(b).hexdigest()==row["sha256"]
        dest=target.joinpath(*path.parts)
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(b)
        seen.add(item.name)
assert seen==set(expected)
print("Verified", len(seen), "selected exact source files from",m["sourceSha"],"with no environment or Git history")
