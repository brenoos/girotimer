/** What a browser says of the device it runs on. */
export type BrowserDevice = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
};

/**
 * Whether the browser runs on an iPhone or an iPad. Every browser there is
 * Safari underneath, whatever its name: none has Web Bluetooth. iPadOS says it
 * is a Mac, and only touch tells them apart.
 */
export function isAppleTouchDevice({ userAgent, platform, maxTouchPoints }: BrowserDevice) {
  if (/Android/.test(userAgent)) return false;
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}
