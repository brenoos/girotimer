/**
 * The writes that carry a packet over a link whose writes are short. Chrome on
 * Android never asks for longer packets than Bluetooth's first ones, which
 * carry 20 bytes: a longer write doesn't arrive. `piece` is where the device
 * can take a packet apart (a cipher's block), when that isn't anywhere.
 */
export function writesOf(
  packet: readonly number[],
  limit: number | undefined,
  piece?: number,
): number[][] {
  if (!limit || packet.length <= limit) return [[...packet]];
  const size = Math.min(piece ?? limit, limit);
  return Array.from({ length: Math.ceil(packet.length / size) }, (_, index) =>
    packet.slice(index * size, (index + 1) * size),
  );
}
