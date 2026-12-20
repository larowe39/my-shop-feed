// Local only: confirm Expo's iOS and Android Hermes exports contain the
// intended sources, rather than treating a successful cached build as proof.
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const platforms = ["ios", "android"];

export async function verifyNativeExportSources(exportDir, paths, sourceRoot = repo, {
  onlyPlatforms = platforms, absent = [],
} = {}) {
  if (!exportDir || paths.length === 0) {
    throw new Error("Usage: node scripts/verify-native-export-sources.mjs EXPORT_DIR SOURCE_PATH [SOURCE_PATH...]");
  }
  if (!onlyPlatforms.length || onlyPlatforms.some((name) => !platforms.includes(name))) {
    throw new Error("Expected a supported native platform.");
  }
  const expected = new Map();
  const validPath = (path) => !path.includes("\\") && !path.includes(":") &&
    !path.split("/").some((part) => !part || part === "." || part === "..");
  for (const path of paths) {
    if (!validPath(path)) {
      throw new Error(`Expected a repository-relative source path: ${path}`);
    }
    expected.set(path, await readFile(join(sourceRoot, path), "utf8"));
  }
  if (absent.some((path) => !validPath(path))) throw new Error("Expected a repository-relative excluded source path.");
  for (const platform of onlyPlatforms) {
    const directory = join(resolve(exportDir), "_expo", "static", "js", platform);
    const names = await readdir(directory).catch((error) => {
      if (error.code === "ENOENT") throw new Error(`${platform}: native bundle directory missing`);
      throw error;
    });
    const maps = names.filter((name) => name.endsWith(".hbc.map")).sort();
    if (!maps.length) throw new Error(`${platform}: no Hermes source map; export with --dump-sourcemap`);
    const seen = new Set();
    for (const name of maps) {
      const bundle = await stat(join(directory, basename(name, ".map"))).catch((error) => {
        if (error.code === "ENOENT") throw new Error(`${platform}: source map has no matching bundle`);
        throw error;
      });
      if (!bundle.isFile() || bundle.size === 0) throw new Error(`${platform}: matching bundle is empty or invalid`);
      const map = JSON.parse(await readFile(join(directory, name), "utf8"));
      if (!Array.isArray(map.sources) || !Array.isArray(map.sourcesContent)) {
        throw new Error(`${platform}: source map does not contain source content`);
      }
      for (const [index, entry] of map.sources.entries()) {
        if (typeof entry !== "string") continue;
        const source = entry.replaceAll("\\", "/").replace(/^\.\//, "");
        const isSource = (path) => source === path || source.endsWith(`/${path}`);
        for (const path of absent) if (isSource(path)) throw new Error(`${platform}: unexpected source in export: ${path}`);
        for (const [path, content] of expected) {
          if (!isSource(path)) continue;
          if (map.sourcesContent[index] !== content) throw new Error(`${platform}: stale or mismatched source: ${path}`);
          seen.add(path);
        }
      }
    }
    for (const path of expected.keys()) {
      if (!seen.has(path)) throw new Error(`${platform}: source missing from export: ${path}`);
    }
  }
  return [...expected.keys()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [directory, ...sources] = process.argv.slice(2);
  verifyNativeExportSources(directory, sources)
    .then((verified) => console.log(`iOS and Android exports match ${verified.length} requested source file(s).`))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
