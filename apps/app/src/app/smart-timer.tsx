import { Redirect } from 'expo-router';

/** Where the Bluetooth screen was when it only had timers: old links still arrive. */
export default function SmartTimerScreen() {
  return <Redirect href="/bluetooth" />;
}
