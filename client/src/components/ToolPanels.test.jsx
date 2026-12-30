// @vitest-environment happy-dom
import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  at,
  button,
  cleanup,
  click,
  focus,
  open,
  panel,
  press,
  setInput,
  setup,
  stubClipboard,
} from "./testUtils";
import {
  AGE_OF_UNIVERSE_SECONDS,
  COMPUTER_PRESETS,
  formatCount,
  formatTime,
  insight,
} from "../utils/bruteForce";

// The 3D scene needs WebGL. Everything around it is ordinary DOM.
vi.mock("@react-three/fiber", async (original) => ({ ...(await original()), Canvas: () => null }));
import App from "../App";
import { keyToLocation } from "../utils/keyspaceHierarchy";

const dialog = () => document.querySelector("dialog");

beforeEach(setup);
afterEach(cleanup);

describe("Time calculator", () => {
  it("updates the rate, time and insight from presets and the slider", async () => {
    await open("/galaxy/0", <App />);
    await press("b", document.body);
    const slider = dialog().querySelector('input[aria-label="Time elapsed"]');
    const metrics = () => [...dialog().querySelectorAll(".section-head .metric")].map((m) => m.textContent);
    const live = () => dialog().querySelector("[aria-live]").textContent;
    const [laptop] = COMPUTER_PRESETS;
    const rate = `${formatCount(laptop.value * laptop.rate)} keys/s`;
    const before = metrics();
    expect(before[0]).not.toBe(rate);

    await click(button(laptop.label, dialog()));
    expect(button(laptop.label, dialog()).getAttribute("aria-pressed")).toBe("true");
    expect(metrics()).toEqual([rate, before[1]]);
    expect(live()).toBe(insight(laptop, AGE_OF_UNIVERSE_SECONDS));

    await setInput(slider, "0");
    expect(metrics()).toEqual([rate, formatTime(1)]);
    expect(live()).toBe(insight(laptop, 1));
  });
});

describe("Compare scales", () => {
  it("recenters the selected scale when the toolbar becomes scrollable", async () => {
    await open("/galaxy/0", <App />);
    await press("x", document.body);
    const strip = dialog().querySelector('[role="toolbar"]');
    const key = button("Bitcoin Key", strip);
    await click(key);

    Object.defineProperties(strip, {
      clientWidth: { value: 332 },
      scrollWidth: { value: 1004 },
    });
    Object.defineProperties(key, {
      offsetLeft: { value: 895 },
      offsetWidth: { value: 109 },
    });
    const scroll = vi.spyOn(strip, "scrollTo").mockImplementation(({ left }) => {
      strip.scrollLeft = Math.min(left, strip.scrollWidth - strip.clientWidth);
    });
    await act(async () => window.dispatchEvent(new Event("resize")));

    expect(scroll).toHaveBeenCalledWith({ left: 783.5, behavior: "instant" });
    expect(strip.hasAttribute("data-overflow-left")).toBe(true);
    expect(strip.hasAttribute("data-overflow-right")).toBe(false);

    strip.scrollLeft = 0;
    await act(async () => strip.dispatchEvent(new Event("scroll")));
    expect(strip.hasAttribute("data-overflow-left")).toBe(false);
    expect(strip.hasAttribute("data-overflow-right")).toBe(true);
  });

  it("selects a level by click and arrow keys, then goes there", async () => {
    await open("/galaxy/0", <App />);
    await press("x", document.body);
    const level = (name) => button(name, dialog().querySelector('[role="toolbar"]'));
    const pressed = () => dialog().querySelector('[role="toolbar"] [aria-pressed="true"]').textContent;

    await click(level("Planet"));
    expect(pressed()).toBe("Planet");

    await focus(level("Planet"));
    for (const [key, name] of [
      ["ArrowRight", "Region"],
      ["ArrowLeft", "Planet"],
      ["Home", "Galaxy"],
      ["End", "Bitcoin Key"],
      ["ArrowLeft", "Quark"],
    ]) {
      await press(key);
      expect(pressed()).toBe(name);
      expect(document.activeElement).toBe(level(name));
    }
    expect(at()).toBe("/galaxy/0");

    await click("Go to Quark");
    expect(at().split("/").at(-2)).toBe("quark");
    expect(panel()).toBeNull();
  });
});

describe("Share location", () => {
  it("preserves Bitcoin Key capitalization in the description and copied context", async () => {
    const writeText = stubClipboard();
    const { path } = keyToLocation("1");
    await open(path, <App />);
    await press("s", document.body);
    const description = dialog().querySelector(".tabs + p").textContent;
    expect(description).toContain("at the Bitcoin Key scale");
    await click("Copy with context");
    expect(writeText).toHaveBeenLastCalledWith(description + "\n\n" + window.location.origin + path);
  });
  it("reports clipboard success and failure, and clears it on tab switch", async () => {
    const writeText = stubClipboard();
    await open("/galaxy/3", <App />);
    await press("s", document.body);
    const url = window.location.origin + "/galaxy/3";
    const status = () => dialog().querySelector('[role="status"]').textContent;
    const description = () => dialog().querySelector(".tabs + p").textContent;
    const failed = "Clipboard unavailable. Select the link above to copy it.";

    for (const [label, text] of [["Copy link", url], ["Copy with context", `${description()}\n\n${url}`]]) {
      await click(label);
      expect(writeText).toHaveBeenLastCalledWith(text);
      expect(status()).toBe("Copied to clipboard");
      await click("Play a tour");
      expect(status()).toBe("");
      await click("This location");

      writeText.mockRejectedValueOnce(new Error("denied"));
      await click(label);
      expect(status()).toBe(failed);
      await click("Play a tour");
      expect(status()).toBe("");
      await click("This location");
    }
  });
});

describe("Navigation history", () => {
  it("disables the current location and jumps back to an earlier one", async () => {
    await open("/galaxy/0", <App />);
    await press("ArrowRight", document.body);
    expect(at()).toBe("/galaxy/1");
    await press("h", document.body);
    const [current, earlier] = dialog().querySelectorAll("li button");
    expect(current.disabled).toBe(true);
    expect(current.getAttribute("aria-current")).toBe("location");
    expect(earlier.disabled).toBe(false);

    await click(earlier);
    expect(at()).toBe("/galaxy/0");
    expect(panel()).toBeNull();
  });
});
