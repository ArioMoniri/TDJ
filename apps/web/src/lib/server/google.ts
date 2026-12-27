import "server-only";
import { api, GOOGLE, GOOGLE_SCOPE, type GoogleFeature, type Session, safeName } from "./oauth";
import { checkUpload, type UploadCheck } from "./uploadVerify";

/**
 * Google with the deployment's own OAuth client: Drive uploads (`drive.file`: TDJ only ever sees files it created)
 * and YouTube playlists (`youtube`). Scopes are granted per feature; `hasScope` tells a route whether to send the
 * DJ back through /api/google/login?scope=<feature> first.
 */
const API = () => (process.env.GOOGLE_API_URL ?? "https://www.googleapis.com").replace(/\/$/, "");
const google = <T>(access: string, path: string, init: RequestInit = {}) =>
  api<T>(access, `${API()}${path}`, init);

export const hasScope = (s: Session, f: GoogleFeature) => (s.scopes ?? []).includes(GOOGLE_SCOPE[f]);
export const grantedFeatures = (s: Session): Record<GoogleFeature, boolean> => ({
  drive: hasScope(s, "drive"),
  youtube: hasScope(s, "youtube"),
});
export const featureLogin = (f: GoogleFeature, next: string) =>
  `/api/google/login?scope=${f}&next=${encodeURIComponent(next)}`;

export interface Profile {
  id: string;
  name: string;
  email?: string;
  picture?: string;
}
export async function profile(access: string): Promise<Profile> {
  const j = await google<{ sub: string; name?: string; email?: string; picture?: string }>(
    access,
    "/oauth2/v3/userinfo",
  );
  return { id: j.sub, name: j.name || j.email || j.sub, email: j.email, picture: j.picture };
}

const FOLDER = "application/vnd.google-apps.folder";
/** The "TDJ" folder in My Drive, created on first use (drive.file only lists what this app created). */
async function tdjFolder(access: string): Promise<string> {
  const q = `name = 'TDJ' and mimeType = '${FOLDER}' and trashed = false and 'root' in parents`;
  const found = await google<{ files?: Array<{ id: string }> }>(
    access,
    `/drive/v3/files?${new URLSearchParams({ q, fields: "files(id)", pageSize: "1" })}`,
  );
  if (found.files?.[0]?.id) return found.files[0].id;
  const made = await google<{ id: string }>(access, "/drive/v3/files?fields=id", {
    method: "POST",
    body: JSON.stringify({ name: "TDJ", mimeType: FOLDER }),
  });
  return made.id;
}

/** Multipart upload (metadata JSON part, then the file) into the TDJ folder; returns the Drive link. */
export async function uploadDrive(
  access: string,
  f: { filename: string; mime: string; text: string },
): Promise<{ id: string; path: string; url: string; verified: UploadCheck }> {
  const folder = await tdjFolder(access);
  const name = safeName(f.filename);
  const boundary = `tdj${Date.now().toString(36)}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify({ name, parents: [folder] }),
    `--${boundary}`,
    `Content-Type: ${f.mime}`,
    "",
    f.text,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const r = await google<{ id: string; name?: string; webViewLink?: string }>(
    access,
    "/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body },
  );
  // asked again: the size and MD5 Drive reports for the stored file against the bytes sent
  const verified = await checkUpload(
    f.text,
    async () => {
      const m = await google<{ size?: string; md5Checksum?: string }>(
        access,
        `/drive/v3/files/${encodeURIComponent(r.id)}?fields=size,md5Checksum`,
      );
      return { size: m.size, hash: m.md5Checksum };
    },
    "md5",
  );
  return {
    id: r.id,
    path: `TDJ/${r.name ?? name}`,
    url: r.webViewLink ?? `https://drive.google.com/file/d/${r.id}/view`,
    verified,
  };
}

// 2026-12: the YouTube calls are shared with the apps, which make them with the DJ's own Google client
export {
  addYoutubeItems,
  checkYoutube,
  createYoutubePlaylist,
  isQuotaError,
  syncYoutube,
  YOUTUBE_BUDGET_MS,
  type YoutubeAddResult,
  youtubeCall,
  youtubePlaylist,
  youtubeUrl,
} from "@/lib/youtubeApi";

export { GOOGLE, GOOGLE_SCOPE };
