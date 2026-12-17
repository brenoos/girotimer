/**
 * What a smart timer reports, whatever its brand. The timer is the source of
 * truth: the app follows these signals instead of touches, and keeps the time
 * the timer measured.
 */
export type SmartTimerSignal =
  /** Both hands placed on the pads. */
  | 'handsOn'
  /** Hands lifted before the timer was ready. */
  | 'handsOff'
  /** Hands held long enough: releasing starts the solve. */
  | 'getSet'
  /** The solve started. `ms` is how long ago, when the timer says. */
  | 'running'
  /** The solve ended. `ms` is the time the timer measured. */
  | 'stopped'
  /** The reset button (GAN): also starts inspection when it is on. */
  | 'reset'
  /** Back to idle. */
  | 'idle';

export type SmartTimerEvent = { signal: SmartTimerSignal; ms?: number };

export type SmartTimerModel = 'gan' | 'qiyi';

/** Which driver a Bluetooth name belongs to, or null for other devices. */
export function modelForName(name: string | null | undefined): SmartTimerModel | null {
  if (!name) return null;
  if (/^gan/i.test(name.trim())) return 'gan';
  if (/^QY-(Timer|Adapter)/i.test(name.trim())) return 'qiyi';
  return null;
}
