import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "./i18n";
import { placeSub, requestLabel, requestWhy, tandaNumbers } from "./request";
import type { Tanda } from "./types";

afterEach(() => setLocale("en"));

const was = { orchestra: "Carlos Di Sarli", orchestraId: "carlos-di-sarli" } as Tanda;

describe("a dancer's request: what the sheet says", () => {
  it("numbers the tandas as the DJ counts them", () => {
    expect(tandaNumbers([])).toBe("");
    expect(tandaNumbers([0])).toBe("1");
    expect(tandaNumbers([0, 9])).toBe("1 and 10");
    expect(tandaNumbers([0, 9, 17])).toBe("1, 10 and 18");
  });
  it("says why there is no place: taken out, no sides, already coming, no slot", () => {
    expect(requestWhy({ places: [], ahead: [], reason: "not-tonight" }, "Osvaldo Pugliese")).toBe(
      "You took Osvaldo Pugliese out of tonight. Bring it back under “Not tonight” first.",
    );
    expect(requestWhy({ places: [], ahead: [], reason: "no-sides" }, "Osvaldo Pugliese")).toBe(
      "The catalogue has no sides of Osvaldo Pugliese for a tanda.",
    );
    expect(requestWhy({ places: [], ahead: [6], reason: "no-place" }, "Osvaldo Pugliese")).toBe(
      "Osvaldo Pugliese is still to come tonight: tanda 7.",
    );
    expect(requestWhy({ places: [], ahead: [6, 14], reason: "no-place" }, "Osvaldo Pugliese")).toBe(
      "Osvaldo Pugliese is still to come tonight: tandas 7 and 15.",
    );
    expect(requestWhy({ places: [], ahead: [], reason: "no-place" }, "Osvaldo Pugliese")).toBe(
      "No tanda still ahead can take Osvaldo Pugliese without breaking the night's gaps.",
    );
  });
  it("describes a place: whose slot it takes and how it sits on the night's energy", () => {
    expect(placeSub(was, 3)).toBe("instead of Carlos Di Sarli · fits the night's energy there");
    expect(placeSub(was, 10)).toBe("instead of Carlos Di Sarli · near the night's energy there");
    expect(placeSub(was, 21.6)).toBe("instead of Carlos Di Sarli · 22 points off the night's energy there");
    expect(placeSub(undefined, 3)).toBe("fits the night's energy there");
  });
  it("labels the edit for Undo, in Turkish too", () => {
    expect(requestLabel("Osvaldo Fresedo", 9)).toBe("Request: Osvaldo Fresedo plays as tanda 9");
    setLocale("tr");
    expect(requestLabel("Osvaldo Fresedo", 9)).toBe("İstek: Osvaldo Fresedo 9. tanda olarak çalacak");
    expect(tandaNumbers([0, 9])).toBe("1 ve 10");
  });
});
