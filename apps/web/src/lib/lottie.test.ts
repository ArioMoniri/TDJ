import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { copyWasm, WASM_FILE, wasmSource } from "../../scripts/lottie-wasm.mjs";

const web = fileURLToPath(new URL("../../", import.meta.url));
const src = join(web, "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

/** 2026-12: the web app fetched the Lottie player's WebAssembly from cdn.jsdelivr.net / unpkg.com at run time. */
describe("the animation player's WebAssembly is served by T-DJ itself", () => {
  it("only lib/lottie.ts imports the player, and it points the player at the local file", () => {
    const direct = files(src)
      .filter((p) => !p.endsWith("lottie.test.ts"))
      .filter((p) => /from "@lottiefiles\/|import\("@lottiefiles\//.test(readFileSync(p, "utf8")))
      .map((p) => p.slice(src.length + 1));
    expect(direct).toEqual(["lib/lottie.ts"]);
    const door = readFileSync(join(src, "lib/lottie.ts"), "utf8");
    expect(door).toContain(`LOTTIE_WASM_URL = "/${WASM_FILE}"`);
    expect(door).toMatch(/^setWasmUrl\(LOTTIE_WASM_URL\);$/m);
    for (const p of files(src).filter((p) => !p.endsWith("lottie.test.ts")))
      expect(readFileSync(p, "utf8"), p).not.toMatch(/cdn\.jsdelivr\.net|unpkg\.com/);
  });

  it("the build copies the installed package's file into public/, before next dev and next build", () => {
    const dir = mkdtempSync(join(tmpdir(), "tdj-wasm-"));
    try {
      const to = copyWasm(dir);
      expect(to).toBe(join(dir, WASM_FILE));
      const bytes = readFileSync(to);
      // a WebAssembly module: "\0asm"
      expect([...bytes.subarray(0, 4)]).toEqual([0, 0x61, 0x73, 0x6d]);
      expect(bytes.equals(readFileSync(wasmSource()))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const pkg = JSON.parse(readFileSync(join(web, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    for (const s of ["dev", "build"])
      expect(pkg.scripts[s], s).toMatch(/^node scripts\/lottie-wasm\.mjs && next /);
  });
});
