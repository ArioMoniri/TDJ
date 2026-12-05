import { afterEach, describe, expect, it } from "vitest";
import { avoidLabel } from "./avoid";
import { setLocale } from "./i18n";

afterEach(() => setLocale("en"));

describe("“No more of this orchestra tonight”: the edit's label", () => {
  it("says what was replaced and what stayed, in the DJ's words", () => {
    expect(avoidLabel("Osvaldo Pugliese", 0, 0)).toBe("No more Osvaldo Pugliese tonight.");
    expect(avoidLabel("Osvaldo Pugliese", 1, 0)).toBe("No more Osvaldo Pugliese tonight: 1 tanda replaced.");
    expect(avoidLabel("Juan D'Arienzo", 3, 0)).toBe("No more Juan D'Arienzo tonight: 3 tandas replaced.");
    expect(avoidLabel("Juan D'Arienzo", 2, 1)).toBe(
      "No more Juan D'Arienzo tonight: 2 tandas replaced. 1 stays (played, locked or kept as it is).",
    );
    expect(avoidLabel("Juan D'Arienzo", 0, 2)).toBe(
      "No more Juan D'Arienzo tonight. 2 stay (played, locked or kept as they are).",
    );
  });
  it("reads in Turkish too", () => {
    setLocale("tr");
    expect(avoidLabel("Osvaldo Pugliese", 2, 1)).toBe(
      "Bu gece artık Osvaldo Pugliese yok: 2 tanda değiştirildi. 1 tanda kalıyor (çalındı, kilitli ya da olduğu gibi tutuluyor).",
    );
  });
});
