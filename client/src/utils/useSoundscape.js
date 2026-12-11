import { useEffect, useRef, useState } from "react";

// All sound is synthesized locally after an explicit gesture.
export default function useSoundscape(depth) {
  const audio = useRef(null);
  const [enabled, setEnabled] = useState(false);
  function toggle() {
    if (!audio.current) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const voices = [55, 82.41, 110.15, 164.8].map((hz) => {
        const osc = ctx.createOscillator();
        osc.frequency.value = hz;
        osc.connect(master);
        osc.start();
        return osc;
      });
      audio.current = { ctx, voices, master };
    }
    const { ctx, master } = audio.current;
    ctx.resume();
    master.gain.setTargetAtTime(enabled ? 0 : 0.044, ctx.currentTime, 0.18);
    setEnabled(!enabled);
  }
  useEffect(() => {
    if (!enabled) return;
    const { ctx, master, voices } = audio.current;
    const now = ctx.currentTime;
    const note = [0, 2, 7, 9, 12, 14, 16, 19, 21, 24, 26, 31][depth - 1];
    voices[3].frequency.setTargetAtTime(164.8 * 2 ** ((note % 12) / 12), now, 0.48);
    for (const ratio of [1, 1.5, 2.001]) {
      const ping = ctx.createOscillator();
      const envelope = ctx.createGain();
      ping.frequency.value = 220 * ratio * 2 ** (note / 12);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(0.55 / ratio, now + 0.045);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 3);
      ping.connect(envelope).connect(master);
      ping.start(now);
      ping.stop(now + 3);
    }
  }, [depth, enabled]);
  useEffect(
    () => () => {
      audio.current?.ctx.close();
    },
    [],
  );
  return { enabled, toggle };
}
