"use client";
import { DotLottieReact, setWasmUrl } from "@lottiefiles/dotlottie-react";

/**
 * The one door to the animation player (2026-12). Its WebAssembly is served by T-DJ itself, on the web as in the
 * apps: the player's default is to fetch it from a public CDN at run time, which breaks offline and
 * under a strict CSP and tells a third party about every visit. `scripts/lottie-wasm.mjs` copies the file from the
 * installed package into `public/` before `next dev` and `next build` (apps/desktop/scripts/build-ui.mjs ships the
 * same file in the apps). Every component imports the player from here, never from the package (lottie.test.ts).
 */
export const LOTTIE_WASM_URL = "/dotlottie-player.wasm";
setWasmUrl(LOTTIE_WASM_URL);

export type { DotLottie } from "@lottiefiles/dotlottie-react";
export { DotLottieReact };
