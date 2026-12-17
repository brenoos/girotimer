import { ganAddress, ganProtocols, isGanCubeName } from '../smartCube/gan';
import { isQiyiCubeName, qiyiAddress, qiyiProtocol } from '../smartCube/qiyi';
import type { CubeProtocol } from '../smartCube/types';
import { modelForName, type SmartTimerModel } from '../smartTimer/types';

export type DeviceKind = 'timer' | 'cube';

/** What a device turned out to be, once its services are known. */
export type Identity =
  { kind: 'timer'; model: SmartTimerModel } | { kind: 'cube'; protocol: CubeProtocol };

/** Whether a device with this name may be one of ours, before connecting to it. */
export function isKnownName(name: string | null | undefined): boolean {
  if (!name) return false;
  return modelForName(name) !== null || isGanCubeName(name) || isQiyiCubeName(name);
}

/**
 * The likely kind, for the list of what was found. GAN's timers and cubes are
 * both called "GAN…", and only the services tell; the cubes' names go on with
 * the model ("GAN12ui…", "GANi4…", "GANicXXX", "MG…").
 */
export function likelyKind(name: string): DeviceKind | null {
  const trimmed = name.trim();
  if (isQiyiCubeName(trimmed) || /^(GAN ?(\d|i|mini|cube)|MG)/i.test(trimmed)) return 'cube';
  return modelForName(trimmed) ? 'timer' : null;
}

/** `services` are full lowercase UUIDs. */
export function identify(name: string, services: readonly string[]): Identity | null {
  if (isQiyiCubeName(name)) {
    return services.includes(qiyiProtocol.service)
      ? { kind: 'cube', protocol: qiyiProtocol }
      : null;
  }
  const gan = isGanCubeName(name)
    ? ganProtocols.find(({ service }) => services.includes(service))
    : undefined;
  if (gan) return { kind: 'cube', protocol: gan };
  const model = modelForName(name);
  return model ? { kind: 'timer', model } : null;
}

/** "AB:12:34:CD:56:EF" (or with dashes, spaces or nothing between) as six bytes. */
export function parseAddress(text: string): number[] | null {
  const digits = text.trim().replace(/[\s:.-]/g, '');
  if (!/^[0-9a-f]{12}$/i.test(digits)) return null;
  return Array.from({ length: 6 }, (_, index) =>
    parseInt(digits.slice(index * 2, index * 2 + 2), 16),
  );
}

export function formatAddress(address: readonly number[]): string {
  return address.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

/**
 * What a cube's address may be, the surest first: the one it was read with
 * before, the system's own (on Android a device's id is its address), what it
 * advertises, and what its name says.
 */
export function addressCandidates(device: {
  id: string;
  name: string;
  address?: readonly number[];
  manufacturerData?: readonly number[];
}): number[][] {
  const candidates = [
    device.address ? [...device.address] : null,
    /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device.id) ? parseAddress(device.id) : null,
    device.manufacturerData && isGanCubeName(device.name)
      ? ganAddress(device.manufacturerData)
      : null,
    qiyiAddress(device.name),
  ];
  const seen = new Set<string>();
  return candidates.filter((address): address is number[] => {
    if (!address || address.length !== 6 || seen.has(address.join())) return false;
    seen.add(address.join());
    return true;
  });
}
