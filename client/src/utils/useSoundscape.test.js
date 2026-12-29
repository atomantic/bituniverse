// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useSoundscape from "./useSoundscape";

const DRONE_HZ = [55, 82.41, 110.15, 164.8];
const SUSPEND_DELAY_MS = 600;

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.setTargetAtTime = vi.fn();
    this.cancelScheduledValues = vi.fn();
    this.setValueAtTime = vi.fn();
    this.linearRampToValueAtTime = vi.fn();
    this.exponentialRampToValueAtTime = vi.fn();
  }
}

class FakeNode {
  constructor() {
    this.connections = [];
    this.disconnect = vi.fn();
  }
  connect(target) {
    this.connections.push(target);
    return target;
  }
}

class FakeOscillator extends FakeNode {
  constructor() {
    super();
    this.frequency = new FakeParam(0);
    this.start = vi.fn();
    this.stop = vi.fn();
    this.onended = null;
  }
}

class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = new FakeParam(1);
  }
}

class FakeAudioContext {
  static instances = [];
  // Set by a test before toggling; applied to the next context constructed.
  static nextResume = null;

  constructor() {
    this.state = "suspended";
    this.currentTime = 0;
    this.destination = new FakeNode();
    this.oscillators = [];
    this.gains = [];
    // Default: state becomes "running" only when resume() resolves.
    this.resumeImpl =
      FakeAudioContext.nextResume ??
      (async () => {
        this.state = "running";
      });
    this.suspend = vi.fn(async () => {
      this.state = "suspended";
    });
    this.close = vi.fn(async () => {
      this.state = "closed";
    });
    this.resume = vi.fn(() => this.resumeImpl());
    FakeAudioContext.instances.push(this);
  }
  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createOscillator() {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Count oscillators created after the four drone voices.
function chimeOscillators(ctx) {
  return ctx.oscillators.slice(DRONE_HZ.length);
}

function noteFrequency(depth) {
  const note = [0, 2, 7, 9, 12, 14, 16, 19, 21, 24, 26, 31][depth - 1];
  return { note, drone: 164.8 * 2 ** ((note % 12) / 12) };
}

describe("useSoundscape", () => {
  let root;
  let latest;
  let host;

  function Harness({ depth }) {
    latest = useSoundscape(depth);
    return null;
  }

  async function flush() {
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
  }

  async function render(depth) {
    await act(async () => {
      root.render(createElement(Harness, { depth }));
    });
  }

  async function toggle() {
    await act(async () => {
      latest.toggle();
    });
    await flush();
  }

  async function advance(ms) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  function ctx() {
    return FakeAudioContext.instances[FakeAudioContext.instances.length - 1];
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("AudioContext", FakeAudioContext);
    FakeAudioContext.instances = [];
    FakeAudioContext.nextResume = null;
    host = document.createElement("div");
    root = createRoot(host);
    await render(1);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("enabling", () => {
    it("resumes the context and fades the master gain in", async () => {
      await toggle();
      expect(latest.enabled).toBe(true);
      expect(ctx().resume).toHaveBeenCalledTimes(1);
      const master = ctx().gains[0];
      expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.044, 0, 0.18);
    });

    it("plays the arrival chime once resume resolves", async () => {
      await toggle();
      expect(ctx().state).toBe("running");
      const pings = chimeOscillators(ctx());
      expect(pings).toHaveLength(3);
      for (const ping of pings) expect(ping.start).toHaveBeenCalledTimes(1);
    });

    it("retunes the fourth drone voice while still suspended", async () => {
      await render(3);
      const resumeGate = deferred();
      FakeAudioContext.nextResume = () => resumeGate.promise;
      await toggle();
      expect(ctx().state).toBe("suspended");
      const { drone } = noteFrequency(3);
      const voice = ctx().oscillators[3];
      expect(voice.frequency.setTargetAtTime).toHaveBeenLastCalledWith(drone, 0, 0.48);
      expect(chimeOscillators(ctx())).toHaveLength(0);
    });

    it("does not create chime nodes while the context never runs", async () => {
      FakeAudioContext.nextResume = async () => {
        throw new Error("blocked");
      };
      await toggle();
      expect(latest.enabled).toBe(true);
      expect(chimeOscillators(ctx())).toHaveLength(0);
    });

    it("plays the chime right away when the context is already running", async () => {
      await toggle();
      await toggle();
      await advance(SUSPEND_DELAY_MS);
      await toggle();
      const before = chimeOscillators(ctx()).length;
      await render(4);
      expect(chimeOscillators(ctx()).length).toBe(before + 3);
    });

    it("plays one chime for the latest depth after two depth changes while suspended", async () => {
      const resumeGate = deferred();
      FakeAudioContext.nextResume = () => resumeGate.promise;
      await toggle();
      await render(2);
      await render(3);
      expect(chimeOscillators(ctx())).toHaveLength(0);
      ctx().state = "running";
      resumeGate.resolve();
      await flush();
      const pings = chimeOscillators(ctx());
      expect(pings).toHaveLength(3);
      const { note } = noteFrequency(3);
      expect(pings[0].frequency.value).toBeCloseTo(220 * 1 * 2 ** (note / 12));
      expect(pings[1].frequency.value).toBeCloseTo(220 * 1.5 * 2 ** (note / 12));
      expect(pings[2].frequency.value).toBeCloseTo(220 * 2.001 * 2 ** (note / 12));
    });

    it("does not play a chime when resume rejects", async () => {
      FakeAudioContext.nextResume = async () => {
        throw new Error("resume failed");
      };
      await toggle();
      expect(chimeOscillators(ctx())).toHaveLength(0);
    });

    it("does not play a chime when resume is still pending after muting", async () => {
      const resumeGate = deferred();
      FakeAudioContext.nextResume = () => resumeGate.promise;
      await toggle();
      await toggle();
      ctx().state = "running";
      resumeGate.resolve();
      await flush();
      expect(chimeOscillators(ctx())).toHaveLength(0);
    });
  });

  describe("muting", () => {
    it("fades the gain out without calling resume and suspends after the fade", async () => {
      await toggle();
      ctx().resume.mockClear();
      await toggle();
      expect(latest.enabled).toBe(false);
      expect(ctx().resume).not.toHaveBeenCalled();
      const master = ctx().gains[0];
      expect(master.gain.cancelScheduledValues).toHaveBeenCalled();
      expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 0, 0.18);
      expect(ctx().suspend).not.toHaveBeenCalled();
      await advance(SUSPEND_DELAY_MS);
      expect(ctx().suspend).toHaveBeenCalledTimes(1);
    });

    it("cancels the pending suspend when sound is turned back on", async () => {
      await toggle();
      await toggle();
      await advance(SUSPEND_DELAY_MS / 2);
      await toggle();
      await advance(SUSPEND_DELAY_MS * 2);
      expect(ctx().suspend).not.toHaveBeenCalled();
      expect(latest.enabled).toBe(true);
    });

    it("lets a chime that is still ringing fade through master and disconnect when it ends", async () => {
      await toggle();
      const ping = chimeOscillators(ctx())[0];
      const envelope = ping.connections[0];
      await toggle();
      expect(envelope.connections).toContain(ctx().gains[0]);
      ping.onended();
      expect(ping.disconnect).toHaveBeenCalledTimes(1);
      expect(envelope.disconnect).toHaveBeenCalledTimes(1);
    });

    it("keeps the sound state and button in step across two quick toggles", async () => {
      await act(async () => {
        latest.toggle();
        latest.toggle();
      });
      await flush();
      expect(latest.enabled).toBe(false);
      await act(async () => {
        latest.toggle();
        latest.toggle();
        latest.toggle();
      });
      await flush();
      expect(latest.enabled).toBe(true);
      expect(ctx().suspend).not.toHaveBeenCalled();
    });
  });

  describe("failures", () => {
    it("stays off and does not throw when AudioContext is undefined", async () => {
      vi.stubGlobal("AudioContext", undefined);
      await toggle();
      expect(latest.enabled).toBe(false);
    });

    it("stays off and does not throw when the AudioContext constructor throws", async () => {
      vi.stubGlobal(
        "AudioContext",
        class {
          constructor() {
            throw new Error("no audio");
          }
        },
      );
      await toggle();
      expect(latest.enabled).toBe(false);
    });

    it("closes a half-built context, keeps enabled false, and rebuilds on the next toggle", async () => {
      const originalCreateOscillator = FakeAudioContext.prototype.createOscillator;
      let calls = 0;
      FakeAudioContext.prototype.createOscillator = function createOscillator() {
        calls += 1;
        if (calls === 2) throw new Error("graph failed");
        return originalCreateOscillator.call(this);
      };
      try {
        await toggle();
        expect(latest.enabled).toBe(false);
        expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);
      } finally {
        FakeAudioContext.prototype.createOscillator = originalCreateOscillator;
      }
      await toggle();
      expect(latest.enabled).toBe(true);
      expect(FakeAudioContext.instances).toHaveLength(2);
    });

    it("does not leak unhandled rejections from resume, suspend or close", async () => {
      const unhandled = vi.fn();
      process.on("unhandledRejection", unhandled);
      try {
        FakeAudioContext.nextResume = async () => {
          throw new Error("resume failed");
        };
        await toggle();
        ctx().suspend.mockImplementation(async () => {
          throw new Error("suspend failed");
        });
        ctx().close.mockImplementation(async () => {
          throw new Error("close failed");
        });
        await toggle();
        await advance(SUSPEND_DELAY_MS);
        await act(async () => {
          root.render(null);
        });
        await flush();
        expect(unhandled).not.toHaveBeenCalled();
      } finally {
        process.off("unhandledRejection", unhandled);
      }
    });
  });

  describe("unmount", () => {
    it("clears the suspend timer and closes the context", async () => {
      await toggle();
      await toggle();
      const context = ctx();
      await act(async () => {
        root.unmount();
      });
      root = createRoot(host);
      expect(context.close).toHaveBeenCalledTimes(1);
      await advance(SUSPEND_DELAY_MS * 2);
      expect(context.suspend).not.toHaveBeenCalled();
    });

    it("cancels a pending chime on unmount", async () => {
      const resumeGate = deferred();
      FakeAudioContext.nextResume = () => resumeGate.promise;
      await toggle();
      await act(async () => {
        root.unmount();
      });
      root = createRoot(host);
      resumeGate.resolve();
      await flush();
      expect(chimeOscillators(ctx())).toHaveLength(0);
    });
  });
});
