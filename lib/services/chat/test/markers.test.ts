import { describe, expect, it } from "vitest";
import { createMarkerFilter } from "../markers";

/** Feeds pieces through a filter and returns what the patient would see. */
function run(pieces: string[]) {
  const filter = createMarkerFilter();
  const shown = pieces.map((p) => filter.push(p)).join("") + filter.end();
  return { shown, ids: filter.ids };
}

describe("createMarkerFilter", () => {
  it("hides slot ids and collects them", () => {
    expect(run(["Dr Ade, Wed 9 Dec, 08:30 [[S14]]\nDr Bisi, 10:00 [[S2]]"])).toEqual({
      shown: "Dr Ade, Wed 9 Dec, 08:30\nDr Bisi, 10:00",
      ids: ["S14", "S2"],
    });
  });

  it("handles an id split across pieces", () => {
    expect(run(["08:30 [", "[S1", "4]", "] done"])).toEqual({ shown: "08:30 done", ids: ["S14"] });
  });

  it("never shows half an id while streaming", () => {
    const filter = createMarkerFilter();
    expect(filter.push("08:30 [[S1")).toBe("08:30");
    expect(filter.push("4]] ok")).toBe(" ok");
  });

  it("keeps brackets that are not slot ids", () => {
    expect(run(["see [[note]] and [x] and [[S9999]]"])).toEqual({ shown: "see [[note]] and [x] and", ids: ["S9999"] });
    expect(run(["an open [[ bracket that never closes"]).shown).toBe("an open [[ bracket that never closes");
  });

  it("lists a repeated id once", () => {
    expect(run(["[[S3]] [[S3]]"]).ids).toEqual(["S3"]);
  });

  it("flushes a held-back bracket at the end", () => {
    expect(run(["price [", "["]).shown).toBe("price [[");
  });
});
