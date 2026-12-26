import { useEffect, useRef, useState } from "react";
import { elapsed, Icon } from "./components";
import { startVisibleClock } from "./clock";

function alertRestEnd() {
  try {
    navigator.vibrate?.([180, 80, 180]);
  } catch {
    // Vibration is optional and may be unavailable on this device.
  }
  try {
    if (typeof AudioContext === "undefined") return;
    const audio = new AudioContext();
    void audio.resume().catch(() => {});
    const start = audio.currentTime;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    gain.connect(audio.destination);
    for (const offset of [0, 0.25]) {
      const oscillator = audio.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = 880;
      oscillator.connect(gain);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.18);
    }
    setTimeout(() => void audio.close().catch(() => {}), 900);
  } catch {
    // Audio is best-effort and can require a prior user interaction.
  }
}

function useVisibleClock(stopAt?: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => startVisibleClock(setNow, stopAt), [stopAt]);
  return now;
}
export function WorkoutTimer({ startedAt }: { startedAt: number }) {
  const now = useVisibleClock();
  return (
    <span>
      <Icon name="clock" size={15} />
      {elapsed(Math.floor((now - startedAt) / 1000))}
    </span>
  );
}
export function RestTimer({
  until,
  alert,
  onExtend,
  onClose,
}: {
  until: number;
  alert: boolean;
  onExtend: () => void;
  onClose: () => void;
}) {
  const now = useVisibleClock(until);
  const remaining = Math.ceil(Math.max(0, until - now) / 1000);
  const previousRemaining = useRef(remaining);
  useEffect(() => {
    if (alert && previousRemaining.current > 0 && remaining === 0)
      alertRestEnd();
    previousRemaining.current = remaining;
  }, [remaining, alert]);
  return (
    <div className="rest-bar">
      <Icon name="clock" />
      <div>
        <small aria-live="polite">
          {remaining ? "组间休息" : "休息结束，准备好再继续"}
        </small>
        <strong aria-live="off">{elapsed(remaining)}</strong>
      </div>
      <button onClick={onExtend}>＋30秒</button>
      <button onClick={onClose}>{remaining ? "跳过" : "关闭"}</button>
    </div>
  );
}
