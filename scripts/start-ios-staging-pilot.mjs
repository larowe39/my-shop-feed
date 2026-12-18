import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const ref = "vmyxehlsuxkgfebbbzmv";
export const stagingUrl = `https://${ref}.supabase.co`;

function isStagingClientKey(key) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    const { role, ref: keyRef } = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return role === "anon" && keyRef === ref;
  } catch {
    return false;
  }
}

export function pilotEnvironment(env) {
  if (env.EXPO_PUBLIC_SUPABASE_URL && ![stagingUrl, stagingUrl + "/"].includes(env.EXPO_PUBLIC_SUPABASE_URL)) {
    throw Error("Clear the non-staging Supabase URL before starting the iPhone pilot.");
  }
  if (env.SUPABASE_SERVICE_ROLE_KEY || env.EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY) {
    throw Error("Clear the server-only Supabase key before starting this client.");
  }
  const key = env.PENCHANT_STAGING_PUBLIC_KEY;
  if (!isStagingClientKey(key)) throw Error("Set PENCHANT_STAGING_PUBLIC_KEY to the publishable key copied from PENCHANT Staging.");
  const out = Object.fromEntries(Object.entries(env).filter(([name]) =>
    !name.startsWith("EXPO_PUBLIC_") && !name.startsWith("PENCHANT_STAGING_") &&
    !name.startsWith("PENCHANT_IOS_BETA_") && name !== "EAS_BUILD_PROFILE"
  ));
  return {
    ...out,
    EXPO_NO_DOTENV: "1",
    EXPO_PUBLIC_SUPABASE_URL: stagingUrl,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: key,
  };
}

async function start(args, env) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    throw Error("Usage: npm run pilot:iphone [-- --check]");
  }

  const expoDirectory = new URL("../node_modules/expo/", import.meta.url);
  let installed;
  try { installed = JSON.parse(readFileSync(new URL("package.json", expoDirectory), "utf8")); }
  catch { throw Error("Run npm ci from the SDK 58 candidate checkout first."); }
  if (!/^58\./.test(installed.version ?? "")) throw Error("This pilot requires the SDK 58 candidate and matching Expo Go.");

  const childEnv = pilotEnvironment(env);
  if (args[0] === "--check") {
    console.log("Local config checks passed. Photo preview, photo replacement, and deletion flags are off. No server started. Expo sign-in, network reachability, and staging credentials were not verified.");
    return 0;
  }
  return await new Promise((resolve, reject) => {
    const cwd = fileURLToPath(new URL("../", import.meta.url));
    const child = spawn(process.execPath, [fileURLToPath(new URL("bin/cli", expoDirectory)), "start", "--go", "--lan"], {
      cwd, env: childEnv, stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(code ?? (signal === "SIGINT" ? 130 : 1)));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await start(process.argv.slice(2), process.env); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
