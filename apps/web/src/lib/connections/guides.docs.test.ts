import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { CONNECTIONS } from "./catalog";
import {
  cliGuides,
  DOC_FILL,
  envMarkdown,
  GUIDES,
  guideMarkdown,
  LINKS,
  linksOf,
  redirects,
  stepsFor,
} from "./guides";

/**
 * 2026-12 — the docs and `tdj connectors` say what the app says: the steps of every guide live in guides.ts, and the
 * blocks between `<!-- guide:ID -->` and `<!-- /guide:ID -->` in docs/CONNECTORS.md, the table in
 * docs/SELF_DEPLOY.md and packages/cli/src/guides.json are rendered from it. This test fails when one of them is
 * out of date; `pnpm guides:build` (this file with UPDATE_GUIDES=1) rewrites them.
 */
const UPDATE = process.env.UPDATE_GUIDES === "1";
const at = (p: string) => new URL(`../../../../../${p}`, import.meta.url);
const read = (p: string) => readFileSync(at(p), "utf8");
const CONNECTORS_MD = "docs/CONNECTORS.md";
const SELF_DEPLOY_MD = "docs/SELF_DEPLOY.md";
const CLI_JSON = "packages/cli/src/guides.json";

const block = (id: string, body: string) => `<!-- ${id} -->\n${body}\n<!-- /${id} -->`;
/** the text between a block's markers, or null when the document has no such block */
function blockOf(doc: string, id: string): string | null {
  const open = `<!-- ${id} -->\n`;
  const close = `\n<!-- /${id} -->`;
  const a = doc.indexOf(open);
  const b = doc.indexOf(close, a);
  return a < 0 || b < 0 ? null : doc.slice(a + open.length, b);
}
function withBlock(doc: string, id: string, body: string): string {
  const cur = blockOf(doc, id);
  if (cur === null) throw new Error(`no <!-- ${id} --> block: add the two markers where the guide belongs`);
  return doc.replace(block(id, cur), block(id, body));
}
/** GitHub's anchor of a heading */
const slug = (h: string) =>
  h
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
const anchors = (doc: string) => new Set([...doc.matchAll(/^#{2,4} (.+)$/gm)].map((m) => slug(m[1] ?? "")));

const cliJson = () => `${JSON.stringify(cliGuides(en), null, 2)}\n`;

if (UPDATE) {
  let doc = read(CONNECTORS_MD);
  for (const g of GUIDES) doc = withBlock(doc, `guide:${g.id}`, guideMarkdown(g, en));
  writeFileSync(at(CONNECTORS_MD), doc);
  writeFileSync(at(SELF_DEPLOY_MD), withBlock(read(SELF_DEPLOY_MD), "guide-env", envMarkdown()));
  writeFileSync(at(CLI_JSON), cliJson());
}

describe("docs/CONNECTORS.md is the app's guides, written out", () => {
  const doc = read(CONNECTORS_MD);

  it("has every guide's block, as guides.ts renders it today (pnpm guides:build)", () => {
    for (const g of GUIDES) expect(blockOf(doc, `guide:${g.id}`), `guide:${g.id}`).toBe(guideMarkdown(g, en));
  });

  it("carries every link a step opens and every address a step asks to paste", () => {
    for (const g of GUIDES) for (const url of linksOf(g)) expect(doc, `${g.id}: ${url}`).toContain(url);
    for (const url of Object.values(LINKS)) expect(doc, url).toContain(url);
    for (const [name, uri] of Object.entries(redirects(DOC_FILL))) expect(doc, name).toContain(uri);
  });

  it("has the section each guide and each service's “Full guide” link points to", () => {
    const have = anchors(doc);
    for (const g of GUIDES) expect(have.has(g.docs), `${g.id} → #${g.docs}`).toBe(true);
    for (const c of CONNECTIONS) expect(have.has(c.docs), `${c.id} → #${c.docs}`).toBe(true);
  });

  it("has a guide for every audience of every service, at most five steps each for a DJ", () => {
    for (const g of GUIDES.filter((x) => x.audience === "dj"))
      for (const on of ["app", "web"] as const) expect(stepsFor(g, on).length, g.id).toBeLessThanOrEqual(5);
    for (const id of ["spotify", "youtube", "google_drive", "dropbox"] as const) {
      expect(GUIDES.some((g) => g.service === id && g.audience === "dj")).toBe(true);
      expect(GUIDES.some((g) => g.service === id && g.audience === "owner")).toBe(true);
    }
  });
});

describe("docs/SELF_DEPLOY.md and the README", () => {
  const self = read(SELF_DEPLOY_MD);

  it("lists every variable and secret an owner guide names, from guides.ts", () => {
    expect(blockOf(self, "guide-env")).toBe(envMarkdown());
    for (const g of GUIDES) for (const e of g.env ?? []) expect(self, e.name).toContain(`\`${e.name}\``);
  });

  it("says the redirect address of each service for the deployer's own domain", () => {
    const r = redirects(DOC_FILL);
    for (const uri of [r.spotifyServer, r.spotifyWeb, r.googleServer, r.dropboxServer, r.dropboxWeb])
      expect(self, uri).toContain(uri);
  });

  it("the README links both guides, and no running instance", () => {
    const readme = read("README.md");
    expect(readme).toContain("docs/CONNECTORS.md");
    expect(readme).toContain("docs/SELF_DEPLOY.md");
    const section = readme.slice(readme.indexOf("## Connectors"), readme.indexOf("## Develop"));
    const links = [...section.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1] ?? "");
    expect(links.length).toBeGreaterThan(1);
    for (const l of links) expect(l, l).toMatch(/^docs\//);
  });
});

describe("tdj connectors", () => {
  it("prints from the same guides (packages/cli/src/guides.json is current)", () => {
    // compared as data: the formatter (biome) lays the file out its own way
    expect(JSON.parse(read(CLI_JSON))).toEqual(JSON.parse(cliJson()));
  });
});
