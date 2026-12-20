// Create two private blank worksheets. No Expo, hosted database, or account.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { blankPilotSession } from "./check-community-pilot-readiness.mjs";

export async function writeBlankPilotSession(destination, choice) {
  const { evidence, catalog } = blankPilotSession(choice);
  await mkdir(destination, { mode: 0o700 });
  const options = { encoding: "utf8", flag: "wx", mode: 0o600 };
  await writeFile(join(destination, "readiness.json"), JSON.stringify(evidence, null, 2) + "\n", options);
  await writeFile(join(destination, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n", options);
}

async function main(args) {
  if (![2, 4].includes(args.length) || args[0] !== "--out" || !args[1] || args[1].startsWith("-") ||
      (args.length === 4 && args[2] !== "--lane")) {
    throw Error("Usage: node scripts/prepare-community-pilot-session.mjs --out NEW_DIRECTORY [--lane demo|community]");
  }
  await writeBlankPilotSession(resolve(args[1]), { lane: args[3] ?? "demo" });
  console.log("Created two blank local forms: readiness.json and catalog.json. No checks have been performed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(() => {
    console.error("Couldn’t create the blank forms. Choose a new local directory and the demo or community lane.");
    process.exitCode = 1;
  });
}
