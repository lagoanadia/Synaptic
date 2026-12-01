import { describe, expect, it } from "vitest";
import { blockColors, inkOn, subjectCode, unitShort } from "./quizColors";

describe("quiz colours and names", () => {
  it("shortens unit names", () => {
    expect(unitShort("UD3 - Spring Boot")).toEqual({ code: "UD3", rest: "Spring Boot" });
    expect(unitShort("UD3")).toEqual({ code: "UD3", rest: "" });
    expect(unitShort("Tema 4: Redes")).toEqual({ code: "T4", rest: "Redes" });
    expect(unitShort("Entregas").code).toBe("Entregas");
  });
  it("codes subjects", () => {
    expect(subjectCode("AD")).toBe("AD");
    expect(subjectCode("PMDM")).toBe("PMDM");
    expect(subjectCode("Acceso a Datos")).toBe("AD");
  });
  it("keeps blocks away from the background", () => {
    expect(blockColors("#3b82f6")).not.toContain("#3b82f6");
    expect(inkOn("#ffd23f")).toBe("#18181b");
    expect(inkOn("#3b82f6")).toBe("#fff");
  });
});
