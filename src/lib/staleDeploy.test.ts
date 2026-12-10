import { describe, expect, it } from "vitest";
import { isStaleDeploy } from "./staleDeploy";

describe("isStaleDeploy", () => {
  it("spots a server action from another version", () => {
    expect(isStaleDeploy(new Error('Failed to find Server Action "78f5". This request might be from an older or newer deployment.'))).toBe(true);
    expect(isStaleDeploy(new Error('Server Action "78f5" was not found on the server.'))).toBe(true);
  });
  it("leaves other errors alone", () => {
    expect(isStaleDeploy(new Error("No he podido leer texto en ese PDF"))).toBe(false);
  });
});
