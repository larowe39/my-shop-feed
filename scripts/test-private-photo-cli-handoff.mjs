import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { execute, STAGING_REF, verifiedBundle } from "./staging/deploy-private-photo-gateway.mjs";

test("default performs no CLI call and rejects arbitrary project refs", () => {
  const run = () => assert.fail("must not execute a CLI command");
  execute([], { run, say() {} });
  assert.throws(() => execute(["--deploy-staging", "production"], { run }), /designated staging/);
  assert.throws(() => execute(["--check", "--remote=somewhere"], { run }), /designated staging/);
});

test("rejects changed pinned source before the CLI", (t) => {
  const root = mkdtempSync(join(tmpdir(), "penchant-tampered-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "supabase/functions/private-fixture-photo"), { recursive: true });
  for (const { path, contents } of verifiedBundle(fileURLToPath(new URL("../", import.meta.url)))) {
    writeFileSync(join(root, path), contents + "\n// changed");
  }
  assert.throws(() => execute(["--check"], { root, run() { assert.fail("CLI called with changed source"); } }), /does not match/);
});

test("failed preflight prevents any deployment", () => {
  const calls = [];
  assert.throws(() => execute(["--deploy-staging", STAGING_REF], { run(args) {
    calls.push(args); return { status: 1 };
  } }), /no deployment attempted/);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 3), ["functions", "list", "--remote=" + STAGING_REF]);
});

test("deploys only the verified named function and confirms inventory", () => {
  const calls = [];
  let directory;
  execute(["--deploy-staging", STAGING_REF], { say() {}, run(args, cwd) {
    directory = cwd;
    assert.deepEqual(readdirSync(join(cwd, "supabase", "functions")), ["private-fixture-photo"]);
    assert.ok(readFileSync(join(cwd, "supabase", "functions", "private-fixture-photo", "index.ts"), "utf8").includes("Deno.serve"));
    assert.ok(!existsSync(join(cwd, ".env")));
    calls.push(args);
    return { status: 0, stdout: "| private-fixture-photo |" };
  } });
  assert.deepEqual(calls.map(c => c.slice(0, 2)), [["functions", "list"], ["init"], ["functions", "deploy"], ["functions", "list"]]);
  assert.deepEqual(calls[2], ["functions", "deploy", "private-fixture-photo", "--remote=" + STAGING_REF, "--use-api", "--yes"]);
  assert.equal(existsSync(directory), false);
});

test("unregistered deployment is not presented as a success", () => {
  assert.throws(() => execute(["--deploy-staging", STAGING_REF], {
    run: () => ({ status: 0, stdout: "No functions" }),
    say: () => assert.fail("unverified result reported as successful"),
  }), /could not be verified/);
});
