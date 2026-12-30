// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  at,
  button,
  cameraCommands,
  cleanup,
  click,
  focus,
  mount,
  open,
  press,
  setup,
} from "./testUtils";
import Explorer from "./Explorer";
import { generateSystemPlanets } from "../utils/solarSystemData";
import { resolveLocation } from "../utils/keyspaceHierarchy";

// The 3D scene needs WebGL. Everything around it is ordinary DOM.
vi.mock("../utils/threeHost", async (original) => ({ ...(await original()), Canvas: () => null }));
import App from "../App";

const rail = (name) => button(name, document.querySelector('nav[aria-label="Zoom depth"]'));
const trigger = () => document.querySelector(".angles > button");
const menu = (id) => document.getElementById(id);

beforeEach(setup);
afterEach(cleanup);

describe("Explorer HUD", () => {
  it("browses the zoom rail without stepping to a sibling galaxy, then opens a level", async () => {
    await open("/galaxy/5", <App />);
    await focus(rail("Galaxy"));
    await press("ArrowLeft");
    expect(document.activeElement).toBe(rail("Galaxy"));
    expect(at()).toBe("/galaxy/5");

    await press("ArrowRight");
    expect(document.activeElement).toBe(rail("Star System"));
    expect(at()).toBe("/galaxy/5");

    // Enter must reach the button: the scene may neither consume it nor act on it.
    const enter = await press("Enter");
    expect(enter.defaultPrevented).toBe(false);
    expect(at()).toBe("/galaxy/5");
    await click(document.activeElement); // the browser's native activation
    expect(at()).toMatch(/^\/galaxy\/5\/star\/\d+$/);
  });

  it("selects a galaxy viewpoint and closes the menu with Escape", async () => {
    const commands = cameraCommands();
    await open("/galaxy/5", <App />);
    const views = [["Core", "core", "M"], ["Edge-on", "edge", ""], ["Top", "top", ""], ["Oblique", "reset", "O"]];
    for (const [label, command, shortcut] of views) {
      await click(trigger());
      await click(button(label + shortcut, menu("galaxy-view-menu")));
      expect(commands.pop()).toBe(command);
      expect(menu("galaxy-view-menu")).toBeNull();
      expect(trigger().textContent).toContain(label + " view");
      expect(document.activeElement).toBe(trigger());
    }

    await click(trigger());
    await focus(menu("galaxy-view-menu").querySelector("button"));
    await press("Escape");
    expect(menu("galaxy-view-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(at()).toBe("/galaxy/5");
    expect(commands).toEqual([]);
  });

  it("browses the worlds menu, dismisses it without ascending and opens a world", async () => {
    const planets = generateSystemPlanets("0", "42");
    const path = "/galaxy/0/star/42";
    await open(path, <App />);
    await click(trigger());
    const items = () => [...menu("system-worlds-menu").querySelectorAll("button")];
    expect(items()).toHaveLength(planets.length);

    await focus(items()[0]);
    const last = planets.length - 1;
    for (const [key, index] of [["ArrowDown", 1], ["ArrowUp", 0], ["ArrowUp", last], ["ArrowDown", 0], ["End", last], ["Home", 0]]) {
      await press(key);
      expect(document.activeElement).toBe(items()[index]);
      expect(trigger().textContent).toContain(planets[index].proceduralName);
    }
    await press("ArrowRight");
    expect(at()).toBe(path);

    await press("Escape");
    expect(menu("system-worlds-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(trigger().textContent).toContain(`${planets.length} worlds`);
    expect(at()).toBe(path);

    await click(trigger());
    await click(items()[2]);
    expect(at()).toBe(`${path}/planet/${planets[2].id}`);
  });

  it("sends camera commands from the toolbar and Shift+Arrow", async () => {
    const commands = cameraCommands();
    await open("/galaxy/5", <App />);
    for (const label of ["Zoom in", "Zoom out", "Rotate left", "Rotate right", "Reset camera"]) await click(label);
    expect(commands.splice(0)).toEqual(["in", "out", "left", "right", "reset"]);

    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
      await press(key, document.body, { shiftKey: true });
    }
    expect(commands).toEqual(["left", "right", "up", "down"]);
    expect(at()).toBe("/galaxy/5");
  });

  // The banner is fed by a click in the 3D view, so it is driven through Explorer's props.
  it("runs the bit flip banner actions", async () => {
    const move = vi.fn();
    const undo = vi.fn();
    const dismiss = vi.fn();
    await mount(
      <Explorer
        index={11}
        title="0000002A"
        range={resolveLocation("string", {})}
        move={move}
        onCamera={() => {}}
        bitFlip={{ bit: 255, from: 0, to: 1, galaxyChanged: true, scale: { jumpText: "1 key" } }}
        onUndoBitFlip={undo}
        onDismissBitFlip={dismiss}
      />
    );
    await click("Undo");
    expect(undo).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
    await click("Dismiss bit flip notice");
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(move).not.toHaveBeenCalled();
    await click("View galaxy");
    expect(dismiss).toHaveBeenCalledTimes(2);
    expect(move).toHaveBeenCalledWith(0);
  });
});
