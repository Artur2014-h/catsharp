import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const committedPath = resolve(root, "src/bindings.ts");

if (!existsSync(committedPath)) {
  console.error("src/bindings.ts is missing. Run `npm run bindings` first.");
  process.exit(1);
}

const tempDir = mkdtempSync(join(tmpdir(), "cat-bindings-"));
const generatedPath = join(tempDir, "bindings.ts");
const normalize = (text) => text.replace(/\r\n/g, "\n");

try {
  const result = spawnSync(
    "cargo",
    ["run", "-q", "-p", "cat-desktop", "--bin", "export-bindings", "--", generatedPath],
    { cwd: root, stdio: "inherit", shell: false },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error("bindings generator failed");
    process.exit(result.status ?? 1);
  }

  const committed = normalize(readFileSync(committedPath, "utf8"));
  const generated = normalize(readFileSync(generatedPath, "utf8"));
  if (committed !== generated) {
    console.error("src/bindings.ts is out of date. Run `npm run bindings` and commit the result.");
    process.exit(1);
  }
  console.log("bindings are up to date");
} finally {
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // best-effort temp cleanup on Windows
  }
}
