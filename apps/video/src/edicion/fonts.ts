/**
 * The bundled faces of the print look (SIL OFL 1.1; the files and their licences live once, in
 * apps/desktop/store/creative/fonts). Loaded through the FontFace API before the first frame is taken; a
 * composition calls `useFaces()` and draws nothing until it returns true (headlines are fitted by measuring them).
 */
import { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";
import abril from "../../../desktop/store/creative/fonts/abril-fatface-latin-400-normal.woff2";
import abrilExt from "../../../desktop/store/creative/fonts/abril-fatface-latin-ext-400-normal.woff2";
import archivoExt from "../../../desktop/store/creative/fonts/archivo-latin-ext-standard-normal.woff2";
import archivo from "../../../desktop/store/creative/fonts/archivo-latin-standard-normal.woff2";
import mono400 from "../../../desktop/store/creative/fonts/chivo-mono-latin-400-normal.woff2";
import mono500 from "../../../desktop/store/creative/fonts/chivo-mono-latin-500-normal.woff2";
import mono400Ext from "../../../desktop/store/creative/fonts/chivo-mono-latin-ext-400-normal.woff2";
import mono500Ext from "../../../desktop/store/creative/fonts/chivo-mono-latin-ext-500-normal.woff2";

const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2116,U+2122,U+2190-2193,U+2212";
const EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1EFF,U+20A0-20C0";

const FILES: Array<[family: string, url: string, d: FontFaceDescriptors]> = [
  ["TDJ Fatface", abril, { weight: "400", unicodeRange: LATIN }],
  ["TDJ Fatface", abrilExt, { weight: "400", unicodeRange: EXT }],
  ["TDJ Archivo", archivo, { weight: "100 900", stretch: "62% 125%", unicodeRange: LATIN }],
  ["TDJ Archivo", archivoExt, { weight: "100 900", stretch: "62% 125%", unicodeRange: EXT }],
  ["TDJ Mono", mono400, { weight: "400", unicodeRange: LATIN }],
  ["TDJ Mono", mono400Ext, { weight: "400", unicodeRange: EXT }],
  ["TDJ Mono", mono500, { weight: "500", unicodeRange: LATIN }],
  ["TDJ Mono", mono500Ext, { weight: "500", unicodeRange: EXT }],
];

let loading: Promise<void> | null = null;
function load(): Promise<void> {
  loading ??= Promise.all(
    FILES.map(async ([family, url, d]) => {
      const face = new FontFace(family, `url(${url}) format("woff2")`, d);
      // every range is fetched now, whether or not the first frame uses it: a Turkish ğ must not wait for a later one
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined);
  return loading;
}

/** true once the faces are in the document; the render waits for it */
export function useFaces(): boolean {
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("T-DJ faces"));
  useEffect(() => {
    let live = true;
    load()
      .then(() => live && setReady(true))
      .finally(() => continueRender(handle));
    return () => {
      live = false;
    };
  }, [handle]);
  return ready;
}
