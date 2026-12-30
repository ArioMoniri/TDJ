import type { Song } from "@tdj/core";
import { describe, expect, it } from "vitest";
import { nowSubject } from "./nowSubject";
import type { PlanEntity } from "./plan";

const song = (id: string) =>
  ({ id, title: id, orchestraId: "o", orchestra: "O", rhythm: "tango" }) as unknown as Song;
const cort = { id: "c", title: "Cortina A", artist: "Band" } as unknown as PlanEntity;

describe("nowSubject", () => {
  const items = [{ kind: "song" }, { kind: "cortina", lengthSec: 45 }, { kind: "break" }, { kind: "song" }];
  const entities: PlanEntity[] = [song("a"), cort, null, song("biagi")];
  it("a tango describes itself", () => {
    expect(nowSubject(items, entities, 0)).toEqual({ song: entities[0], next: false, cortina: null });
  });
  it("a cortina names itself and offers the next tanda's first song", () => {
    const s = nowSubject(items, entities, 1);
    expect(s.cortina).toEqual({ title: "Cortina A", artist: "Band", lengthSec: 45 });
    expect(s.next).toBe(true);
    expect(s.song?.id).toBe("biagi");
  });
  it("a break offers the next song too; the night's end offers nothing", () => {
    expect(nowSubject(items, entities, 2).song?.id).toBe("biagi");
    expect(nowSubject(items, [song("a"), cort, null, null], 1)).toMatchObject({ song: null, next: false });
  });
});
