import { describe, expect, it } from "vitest";
import { hasVisiblePart } from "./tool-part";

describe("hasVisiblePart", () => {
  it("is false before anything renders", () => {
    expect(hasVisiblePart([])).toBe(false);
    expect(
      hasVisiblePart([
        { type: "step-start" },
        { type: "reasoning", text: "thinking hard" },
      ]),
    ).toBe(false);
    expect(hasVisiblePart([{ type: "text", text: "  \n" }])).toBe(false);
  });

  it("is true once text or a tool card shows", () => {
    expect(hasVisiblePart([{ type: "text", text: "Hi" }])).toBe(true);
    expect(hasVisiblePart([{ type: "tool-querySalesSql" }])).toBe(true);
    expect(hasVisiblePart([{ type: "dynamic-tool" }])).toBe(true);
  });
});
