import { useEffect, useRef, useState } from "react";

const DRONE_HZ = [55, 82.41, 110.15, 164.8];
const SUSPEND_DELAY_MS = 600;
const MASTER_GAIN = 0.044;
const noop = () => {};

// Run a Web Audio call that may throw or return a rejected promise.
function attempt(fn) {
  try {
    return Promise.resolve(fn());
  } catch (error) {
    return Promise.reject(error);
  }
}

function closeQuietly(ctx) {
  attempt(() => ctx.close()).catch(noop);
}

// Returns null (and closes any partial context) if the audio graph cannot be built.
function createGraph() {
  let ctx = null;
  try {
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const voices = DRONE_HZ.map((hz) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = hz;
      osc.connect(master);
      osc.start();
      return osc;
    });
    return { ctx, master, voices, resumed: null };
  } catch {
    if (ctx) closeQuietly(ctx);
    return null;
  }
}

function playChime({ ctx, master }, note) {
  const now = ctx.currentTime;
  for (const ratio of [1, 1.5, 2.001]) {
    const ping = ctx.createOscillator();
    const envelope = ctx.createGain();
    ping.frequency.value = 220 * ratio * 2 ** (note / 12);
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(0.55 / ratio, now + 0.045);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 3);
    ping.connect(envelope).connect(master);
    ping.onended = () => {
      ping.disconnect();
      envelope.disconnect();
    };
    ping.start(now);
    ping.stop(now + 3);
  }
}

// All sound is synthesized locally after an explicit gesture.
export default function useSoundscape(depth) {
  const audio = useRef(null);
  const enabledRef = useRef(false);
  const suspendTimer = useRef(null);
  const [enabled, setEnabled] = useState(false);

  function cancelSuspend() {
    clearTimeout(suspendTimer.current);
    suspendTimer.current = null;
  }

  function mute() {
    cancelSuspend();
    const { ctx, master } = audio.current;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    // Five time constants fit in the suspend delay, so the cut is inaudible.
    master.gain.setTargetAtTime(0, now, 0.12);
    enabledRef.current = false;
    setEnabled(false);
    suspendTimer.current = setTimeout(() => {
      suspendTimer.current = null;
      attempt(() => ctx.suspend()).catch(noop);
    }, SUSPEND_DELAY_MS);
  }

  function unmute() {
    cancelSuspend();
    if (!audio.current) {
      audio.current = createGraph();
      if (!audio.current) return;
    }
    const graph = audio.current;
    const now = graph.ctx.currentTime;
    graph.resumed = attempt(() => graph.ctx.resume()).then(
      () => true,
      () => false,
    );
    graph.master.gain.cancelScheduledValues(now);
    graph.master.gain.setTargetAtTime(MASTER_GAIN, now, 0.18);
    enabledRef.current = true;
    setEnabled(true);
  }

  function toggle() {
    if (enabledRef.current) mute();
    else unmute();
  }

  useEffect(() => {
    if (!enabled || !audio.current) return undefined;
    const graph = audio.current;
    const note = [0, 2, 7, 9, 12, 14, 16, 19, 21, 24, 26, 31][depth - 1];
    graph.voices[3].frequency.setTargetAtTime(
      164.8 * 2 ** ((note % 12) / 12),
      graph.ctx.currentTime,
      0.48,
    );
    // Cancelled on depth change, mute, or unmount so chimes never stack.
    let cancelled = false;
    if (graph.ctx.state === "running") {
      playChime(graph, note);
    } else if (graph.resumed) {
      graph.resumed.then((resumed) => {
        if (resumed && !cancelled && graph.ctx.state === "running") playChime(graph, note);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [depth, enabled]);

  useEffect(
    () => () => {
      cancelSuspend();
      const graph = audio.current;
      audio.current = null;
      if (graph) closeQuietly(graph.ctx);
    },
    [],
  );

  return { enabled, toggle };
}
