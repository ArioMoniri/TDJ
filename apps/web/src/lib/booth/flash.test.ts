import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLASH_MS, flash, useFlash } from "./flash";

describe("the Booth's key flash", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useFlash.setState({ flash: null });
  });
  afterEach(() => vi.useRealTimers());

  it("shows what ran, then leaves by itself", () => {
    flash("Hold");
    expect(useFlash.getState().flash).toMatchObject({ text: "Hold", armed: false });
    vi.advanceTimersByTime(FLASH_MS);
    expect(useFlash.getState().flash).toBeNull();
  });
  it("says when a press only armed the action, and a new press restarts the time", () => {
    flash("Next", "armed");
    const first = useFlash.getState().flash!;
    expect(first.armed).toBe(true);
    vi.advanceTimersByTime(FLASH_MS - 100);
    flash("Next", "ran");
    const second = useFlash.getState().flash!;
    expect(second.armed).toBe(false);
    expect(second.n).not.toBe(first.n);
    vi.advanceTimersByTime(FLASH_MS - 100);
    expect(useFlash.getState().flash).not.toBeNull();
    vi.advanceTimersByTime(100);
    expect(useFlash.getState().flash).toBeNull();
  });
  it("stays silent for a press that did nothing", () => {
    flash("Next", "ignored");
    flash("");
    expect(useFlash.getState().flash).toBeNull();
  });
});
