import { describe, expect, it } from "vitest";
import { folderDrop, folderTransport, icloudTransport, spaceFolder, syncFolderStatus } from "./transports";

/** a fake native side: one folder of files per command family */
function fakeNative() {
  const files: Record<string, Map<string, { data: string; modified: number }>> = {};
  const calls: string[] = [];
  let t = 1;
  const invoke = async <T,>(cmd: string, a: Record<string, unknown> = {}): Promise<T> => {
    calls.push(cmd);
    const [kind, op] = cmd.split("_") as [string, string];
    const key = `${kind}/${a.space}`;
    files[key] ??= new Map();
    const dir = files[key]!;
    if (op === "status") return { available: true, name: "Dropbox" } as T;
    if (op === "list")
      return [...dir].map(([name, f]) => ({ name, modified: f.modified, size: f.data.length })) as T;
    if (op === "read") return (dir.get(a.name as string)?.data ?? null) as T;
    if (op === "write") dir.set(a.name as string, { data: a.data as string, modified: t++ });
    if (op === "remove") dir.clear();
    return undefined as T;
  };
  return { invoke, files, calls };
}

const RID = "AAAAAAAAAAAAAAAAAAAAAA";

describe("sync folder transport", () => {
  it("writes and reads records through syncfolder_* in its own hashed space", async () => {
    const n = fakeNative();
    const t = await folderTransport("space-id", n.invoke);
    expect(t.name).toBe("syncfolder");
    await t.push([{ rid: RID, blob: "c2VhbGVk" }]);
    expect(n.calls).toContain("syncfolder_write");
    expect(n.calls.some((c) => c.startsWith("icloud_"))).toBe(false);
    const first = await t.pull(null);
    expect(first.items).toEqual([{ rid: RID, blob: "c2VhbGVk" }]);
    // nothing changed: nothing read again
    const again = await t.pull(first.cursor);
    expect(again.items).toEqual([]);
    const space = await spaceFolder("space-id", "syncfolder");
    expect(space).toHaveLength(32);
    expect(space).not.toBe(await spaceFolder("space-id", "icloud"));
    expect(Object.keys(n.files)).toContain(`syncfolder/${space}`);
    await folderDrop("space-id", n.invoke);
    expect((await t.pull(null)).items).toEqual([]);
  });

  it("iCloud keeps its own commands", async () => {
    const n = fakeNative();
    const t = await icloudTransport("space-id", n.invoke);
    await t.push([{ rid: RID, blob: "eA" }]);
    expect(n.calls).toEqual(["icloud_write"]);
  });

  it("status answers unsupported when the native side has no such command (web, older builds)", async () => {
    const fail = async () => {
      throw new Error("no command");
    };
    expect(await syncFolderStatus(fail as never)).toEqual({ available: false, reason: "unsupported" });
    expect((await syncFolderStatus(fakeNative().invoke)).name).toBe("Dropbox");
  });
});
