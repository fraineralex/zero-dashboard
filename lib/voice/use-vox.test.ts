import { describe, expect, it } from "vitest";
import { voiceCommand, VOICE_FINAL_PAUSE_MS } from "./use-vox";

describe("voice command gate", () => {
  it("ignores silence, filler and overlong transcripts", () => {
    for (const text of ["", "   ", "ah", "mmm", "hola gracias", "ah eh", "x".repeat(501)]) expect(voiceCommand(text)).toBeNull();
  });
  it("preserves Spanish requests and normalizes only whitespace", () => {
    expect(voiceCommand("  Muéstrame  nómina\npor departamento  ")).toBe("Muéstrame nómina por departamento");
    expect(voiceCommand("inventario")).toBe("inventario");
    expect(voiceCommand("nómina")).toBe("nómina");
  });
  it("accepts English requests, discards filler and uses a bounded final pause", () => {
    expect(voiceCommand("payroll")).toBe("payroll");
    expect(voiceCommand("thank you")).toBeNull();
    expect(VOICE_FINAL_PAUSE_MS).toBe(450);
  });
});
