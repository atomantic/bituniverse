// Shared DOM helpers for the happy-dom interaction tests.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { CAMERA_EVENT } from "../utils/sceneKit";

const roots = [];
const listeners = [];
let restores = [];

export function setup() {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  replaceProperty(Element.prototype, "scrollTo", () => {});
}

export async function cleanup() {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  for (const listener of listeners.splice(0)) window.removeEventListener(CAMERA_EVENT, listener);
  for (const restore of restores.reverse()) restore();
  restores = [];
  document.body.innerHTML = "";
  vi.restoreAllMocks();
}

function replaceProperty(target, name, value) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else delete target[name];
  });
}

export function stubClipboard() {
  const writeText = vi.fn(async () => {});
  replaceProperty(navigator, "clipboard", { writeText });
  return writeText;
}

export async function mount(element) {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  await act(async () => root.render(element));
}

export async function open(path, element) {
  window.history.replaceState(null, "", path);
  await mount(element);
}

export const at = () => window.location.pathname;
export const panel = () => document.querySelector("dialog h2")?.textContent ?? null;

export function button(label, scope = document) {
  const found = [...scope.querySelectorAll("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent.trim()) === label
  );
  if (!found) throw new Error("no button: " + label);
  return found;
}

export const click = (target) =>
  act(async () => (typeof target === "string" ? button(target) : target).click());

export const focus = (element) => act(async () => element.focus());

// Returns the event so a test can check whether the default action was consumed.
export async function press(key, target = document.activeElement, modifiers = {}) {
  const event = new KeyboardEvent("keydown", { key, ...modifiers, bubbles: true, cancelable: true });
  await act(async () => target.dispatchEvent(event));
  return event;
}

export const setInput = (input, value) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

export function cameraCommands() {
  const commands = [];
  const listener = ({ detail }) => commands.push(detail);
  window.addEventListener(CAMERA_EVENT, listener);
  listeners.push(listener);
  return commands;
}
