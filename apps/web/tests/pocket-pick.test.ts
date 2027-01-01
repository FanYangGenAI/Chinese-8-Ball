import { pocketProfiles, resolveRuntimeConfig } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import { pickPocketAt, pocketOpeningCenter } from "../src/interaction/pocket-pick";

describe("setup pocket picking", () => {
  it("selects each pocket from a point on its opening", () => {
    const runtime = resolveRuntimeConfig({});
    for (const profile of pocketProfiles(runtime.table)) {
      expect(pickPocketAt(profile.openingCenter, runtime)).toBe(profile.id);
      expect(pocketOpeningCenter(runtime, profile.id)).toEqual(profile.openingCenter);
    }
  });

  it("ignores points near the table center", () => {
    const runtime = resolveRuntimeConfig({});
    expect(pickPocketAt({ x: 0, y: 0 }, runtime)).toBeNull();
  });
});
