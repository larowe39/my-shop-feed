#!/usr/bin/env python3
"""Emit only exact public, previously approved text source as bounded log chunks.
No credentials, artifacts, hosted access or installed dependencies are read.
"""
import base64,gzip,hashlib,io,json,os,pathlib,re,sys,tarfile
repo=pathlib.Path(sys.argv[1]).resolve()
root=pathlib.Path(sys.argv[2]).resolve()
shard=int(sys.argv[3]);count=6
assert 0<=shard<count
sha=lambda b:hashlib.sha256(b).hexdigest()
allowed_roots={"app","components","hooks","lib","constants","scripts","catalog-data","docs","supabase","plugins","patches","tools","modules","server","assets"}
root_names={"package.json","package-lock.json","app.json","app.config.js","app.config.ts","tsconfig.json","metro.config.js","babel.config.js","eslint.config.js","expo-env.d.ts","eas.json","index.js",".gitignore"}
text_suffix={".ts",".tsx",".js",".jsx",".mjs",".cjs",".json",".md",".txt",".sql",".py",".sh",".css",".svg",".swift",".kt",".java",".xml",".yml",".yaml",".toml",".patch",".podspec"}
bad_parts={".git","node_modules",".expo",".codex",".aws",".agents","%AppData%"}
def public_text(p):
 if not isinstance(p,str) or not p or "\\" in p:return False
 path=pathlib.PurePosixPath(p)
 if path.is_absolute() or '..' in path.parts or any(part in bad_parts or part.startswith(".env") or part.startswith(".npmrc") for part in path.parts):return False
 return p in root_names or path.parts[0] in allowed_roots and path.suffix.lower() in text_suffix
def group(p):
 first=pathlib.PurePosixPath(p).parts[0]
 if first in {"app","components","hooks","constants"}:return 0
 if first in {"lib","catalog-data","docs","supabase"}:return 1+int(sha(p.encode())[:8],16)%2
 return 3+int(sha(p.encode())[:8],16)%3
approved={}
def add(p,h):
 if public_text(p) and isinstance(h,str) and re.fullmatch("[0-9a-f]{64}",h):approved.setdefault(p,set()).add(h)
base=json.loads((repo/"bbt-ci/app-source/manifest.json").read_text())
for f in base["files"]:add(f.get("path"),f.get("sha256"))
# The exact replay preceding this step asserts actual before/after files; the
# export additionally verifies every included byte against a public source
# manifest, so source added outside the approved manifests is not emitted.
for manifest in sorted((repo/"bbt-ci/overlays").glob("*/manifest.json")):
 data=json.loads(manifest.read_text());files=data.get("files",[])
 if not isinstance(files,list):continue
 for f in files:
  if isinstance(f,dict):add(f.get("path"),f.get("afterSha256"))
rows=[];payload={};mismatch=[]
for p,hashes in sorted(approved.items()):
 if group(p)!=shard:continue
 q=root/p
 if not q.exists():continue
 if q.is_symlink() or not q.is_file() or not q.resolve().is_relative_to(root):raise RuntimeError("Invalid source path")
 b=q.read_bytes();h=sha(b)
 if h not in hashes:
  mismatch.append(p);continue
 # Refuse binary masquerading as text; no other contents are sent.
 try:b.decode("utf-8")
 except UnicodeDecodeError:
  mismatch.append(p);continue
 if b"\0" in b: mismatch.append(p);continue
 rows.append({"path":p,"bytes":len(b),"sha256":h});payload[p]=b
# A mismatch is reported only as a path, not contents, so partial source cannot
# be mistaken for an exact current consolidated checkpoint.
if mismatch:
 print("PENCHANT_RECOVERY_INCOMPLETE "+json.dumps(mismatch,separators=(",",":")))
 raise RuntimeError("Source could not be bound to the public manifest")
assert rows
meta=json.dumps({"schema":"penchant-public-text-recovery-v1","shard":shard,"shards":count,"head":os.environ.get("GITHUB_SHA","local-base-rehearsal"),"files":rows},sort_keys=True,separators=(",",":")).encode()
buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode="w",format=tarfile.PAX_FORMAT) as out:
 for p,b in [("RECOVERY-MANIFEST.json",meta),*payload.items()]:
  item=tarfile.TarInfo(p);item.size=len(b);item.mode=0o644;item.mtime=0;out.addfile(item,io.BytesIO(b))
blob=gzip.compress(buf.getvalue(),compresslevel=9,mtime=0)
# Log lines are deliberately small; the connector can read the exact bytes
# without a GitHub artifact or any extra storage purchase.
encoded=base64.b64encode(blob).decode();width=3000;parts=[encoded[i:i+width] for i in range(0,len(encoded),width)]
assert len(blob)<3*1024*1024
print(f"PENCHANT_RECOVERY_BEGIN {shard} {len(rows)} {len(blob)} {sha(blob)} {len(parts)}")
for i,part in enumerate(parts):print(f"PENCHANT_RECOVERY_CHUNK {shard} {i:05d} {part}")
print(f"PENCHANT_RECOVERY_END {shard} {sha(blob)}")
