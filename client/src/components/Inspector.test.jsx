// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { at, cleanup, click, focus, open, panel, press, setup, stubClipboard } from "./testUtils";
import { keyToLocation } from "../utils/keyspaceHierarchy";

// The 3D scene needs WebGL. Everything around it is ordinary DOM.
vi.mock("../utils/threeHost", async (original) => ({ ...(await original()), Canvas: () => null }));
import App from "../App";

const cells = () => [...document.querySelectorAll('[aria-label="256-bit binary matrix"] button')];
const status = () => document.querySelector('dialog [role="status"]').textContent;

async function inspect(path) {
  await open(path, <App />);
  await press("i", document.body);
}

beforeEach(setup);
afterEach(cleanup);

describe("Bit inspector", () => {
  it("labels the depth-12 dialog as Bit inspector instead of Location details", async () => {
    await inspect(keyToLocation("2a").path);
    expect(document.querySelector("dialog").getAttribute("aria-label")).toBe("Bit inspector");
  });
  it.each([["1", "1 one · 255 zeros"], ["F".repeat(63) + "E", "255 ones · 1 zero ·"]])("uses singular counts for a synthetic value", async (hex, expected) => {
    await inspect(keyToLocation(hex).path);
    expect(document.querySelector(".bit-metrics").textContent).toContain(expected);
  });
  it("moves around the 16×16 grid from the keyboard", async () => {
    const { path } = keyToLocation("2a");
    await inspect(path);
    await focus(cells()[0]);
    const moves = [
      ["ArrowLeft", 0],
      ["ArrowUp", 0],
      ["ArrowRight", 1],
      ["ArrowDown", 17],
      ["End", 31],
      ["Home", 16],
      ["ArrowUp", 0],
      ["End", 255, { ctrlKey: true }],
      ["ArrowRight", 255],
      ["ArrowDown", 255],
      ["ArrowLeft", 254],
      ["Home", 0, { ctrlKey: true }],
    ];
    for (const [key, index, modifiers] of moves) {
      const event = await press(key, document.activeElement, modifiers);
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(cells()[index]);
      expect(cells().filter((cell) => cell.tabIndex === 0)).toEqual([cells()[index]]);
    }
    expect(at()).toBe(path);
  });

  it("announces whether Copy hex reached the clipboard", async () => {
    const writeText = stubClipboard();
    await inspect(keyToLocation("2a").path);
    await click("Copy hex");
    expect(writeText).toHaveBeenCalledWith("2A".padStart(64, "0"));
    expect(status()).toBe("Hex key copied to clipboard");

    writeText.mockRejectedValueOnce(new Error("denied"));
    await click("Copy hex");
    expect(status()).toBe("Could not copy; select hex to copy");
  });
});

describe("Inspector route", () => {
  it("jumps to a parent level and closes", async () => {
    await inspect("/galaxy/0/star/42/planet/3");
    const route = (name) =>
      [...document.querySelectorAll("dialog button.line")].find((b) => b.textContent.startsWith(name + "#"));
    await click(route("Star System"));
    expect(at()).toBe("/galaxy/0/star/42");
    expect(panel()).toBeNull();

    await press("i", document.body);
    await click(route("Galaxy"));
    expect(at()).toBe("/galaxy/0");
    expect(panel()).toBeNull();
  });
});
