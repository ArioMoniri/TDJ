#!/usr/bin/env node
// The animation player's WebAssembly, copied from the installed package into public/ so T-DJ serves it itself
// (src/lib/lottie.ts). Runs before `next dev` and `next build` (package.json); the copy is not committed.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WASM_FILE = "dotlottie-player.wasm";
const web = join(dirname(fileURLToPath(import.meta.url)), "..");

/** the file inside the installed @lottiefiles/dotlottie-web (the React player's own dependency) */
export function wasmSource() {
  const req = createRequire(createRequire(join(web, "package.json")).resolve("@lottiefiles/dotlottie-react"));
  return join(dirname(req.resolve("@lottiefiles/dotlottie-web")), WASM_FILE);
}

/** copies it into `dir` (default: public/) and returns the copy's path */
export function copyWasm(dir = join(web, "public")) {
  mkdirSync(dir, { recursive: true });
  const to = join(dir, WASM_FILE);
  copyFileSync(wasmSource(), to);
  return to;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) copyWasm();
