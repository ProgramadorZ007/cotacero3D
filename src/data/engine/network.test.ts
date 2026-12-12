import { describe, expect, it } from "vitest";
import { projectBlockedEdges } from "./network";

describe("projectBlockedEdges", () => {
  const network = { edgeIds: new Set(["b", "a", "c"]) };

  it("filtra ids inexistentes, quita duplicados y ordena", () => {
    expect(projectBlockedEdges(["c", "x", "a", "c"], network)).toEqual(["a", "c"]);
  });

  it("devuelve vacío sin ids", () => {
    expect(projectBlockedEdges([], network)).toEqual([]);
  });
});
