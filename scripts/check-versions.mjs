import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (relative) => readFileSync(resolve(root, relative), "utf8");

const pkg = JSON.parse(read("package.json"));
const tauriConfig = JSON.parse(read("src-tauri/tauri.conf.json"));
const rootCargo = read("Cargo.toml");
const workspaceVersionMatch = rootCargo.match(/\[workspace\.package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);
const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

if (!workspaceVersionMatch) {
  console.error("Cargo.toml: [workspace.package] version not found");
  process.exit(1);
}

const versions = {
  "package.json": pkg.version,
  "Cargo.toml [workspace.package]": workspaceVersionMatch[1],
  "src-tauri/tauri.conf.json": tauriConfig.version,
};

let failed = false;
for (const [source, version] of Object.entries(versions)) {
  if (typeof version !== "string" || !semver.test(version)) {
    console.error(`invalid or missing semver in ${source}: ${String(version)}`);
    failed = true;
  }
}

const distinct = new Set(Object.values(versions));
if (distinct.size !== 1) {
  console.error("version mismatch:", versions);
  failed = true;
}

if (failed) process.exit(1);
console.log(`versions match: ${pkg.version}`);
