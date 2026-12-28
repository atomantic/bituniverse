import { describe, expect, it } from "vitest";
import { splitLocationLabel } from "./locationLabel";

describe("splitLocationLabel", () => {
  it("returns the deepest location as the title and keeps its parent path", () => {
    expect(splitLocationLabel("Galaxy 0 › Star System 42 › Bitcoin Key ABC12345")).toEqual({
      title: "Bitcoin Key ABC12345",
      parentPath: "Galaxy 0 › Star System 42",
    });
  });

  it("keeps single segment and missing labels usable", () => {
    expect(splitLocationLabel("Xaremias")).toEqual({ title: "Xaremias", parentPath: "" });
    expect(splitLocationLabel(null)).toEqual({ title: "", parentPath: "" });
  });
});
