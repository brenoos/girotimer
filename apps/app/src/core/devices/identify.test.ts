import { describe, expect, it } from 'vitest';

import { ganProtocols } from '../smartCube/gan';
import { qiyiProtocol } from '../smartCube/qiyi';
import {
  addressCandidates,
  formatAddress,
  identify,
  isKnownName,
  likelyKind,
  parseAddress,
} from './identify';

const FFF0 = '0000fff0-0000-1000-8000-00805f9b34fb';

describe('what a device is', () => {
  it('tells GAN’s cubes from its timers by their services', () => {
    for (const protocol of ganProtocols) {
      expect(identify('GAN12ui', [FFF0, protocol.service])).toEqual({ kind: 'cube', protocol });
    }
    expect(identify('GAN12ui', [FFF0])).toEqual({ kind: 'timer', model: 'gan' });
    expect(identify('GAN-06B7', [])).toEqual({ kind: 'timer', model: 'gan' });
  });

  it('tells QiYi’s by their names', () => {
    expect(identify('QY-QYSC-S-A0E6', [FFF0])).toEqual({ kind: 'cube', protocol: qiyiProtocol });
    expect(identify('XMD-TornadoV4-i-034C', [FFF0])).toMatchObject({ kind: 'cube' });
    // A model that came later, as a person's cube announced itself.
    expect(identify('QY-MProV3-i-1B8C', [FFF0])).toEqual({ kind: 'cube', protocol: qiyiProtocol });
    expect(identify('QY-Timer-1234', [FFF0])).toEqual({ kind: 'timer', model: 'qiyi' });
    // A cube that doesn't have the service isn't one we can read.
    expect(identify('QY-QYSC-S-A0E6', [])).toBeNull();
  });

  it('leaves other devices alone', () => {
    for (const name of ['AirPods', 'AiCube_1234', 'WCU_MY32_A388', '']) {
      expect(isKnownName(name)).toBe(false);
      expect(identify(name, [FFF0, ganProtocols[0]!.service])).toBeNull();
    }
    expect(isKnownName(null)).toBe(false);
    for (const name of ['GANi4_A26E', 'gan-timer', 'QY-Timer-1', 'QY-QYSC-S-A0E6', 'MG3Ai_1']) {
      expect(isKnownName(name)).toBe(true);
    }
  });

  it('guesses the kind for the list', () => {
    for (const name of ['GAN12ui--B3C', 'GANi4_A26E', 'GANicXXX', 'MG3Ai', 'QY-QYSC-S-A0E6']) {
      expect(likelyKind(name)).toBe('cube');
    }
    for (const name of ['GAN-06B7', 'GAN Halo', 'QY-Timer-1', 'QY-Adapter-2']) {
      expect(likelyKind(name)).toBe('timer');
    }
    expect(likelyKind('AirPods')).toBeNull();
  });
});

describe('addresses', () => {
  const address = [0xab, 0x12, 0x34, 0xcd, 0x56, 0xef];

  it('are read however they are typed', () => {
    for (const text of [
      'AB:12:34:CD:56:EF',
      'ab-12-34-cd-56-ef',
      ' ab1234cd56ef ',
      'AB 12 34 CD 56 EF',
    ])
      expect(parseAddress(text)).toEqual(address);
    for (const text of ['', 'AB:12:34:CD:56', 'AB:12:34:CD:56:EF:00', 'GB:12:34:CD:56:EF'])
      expect(parseAddress(text)).toBeNull();
    expect(formatAddress(address)).toBe('AB:12:34:CD:56:EF');
    expect(formatAddress([0, 1, 2, 3, 4, 5])).toBe('00:01:02:03:04:05');
  });

  it('come from where they can, the surest first, once each', () => {
    const advertised = [9, 9, 9, ...[...address].reverse()];
    expect(addressCandidates({ id: 'ios-id', name: 'GAN12ui' })).toEqual([]);
    expect(
      addressCandidates({ id: 'ios-id', name: 'GAN12ui', manufacturerData: advertised }),
    ).toEqual([address]);
    expect(
      addressCandidates({ id: 'AB:12:34:CD:56:EF', name: 'GAN12ui', manufacturerData: advertised }),
    ).toEqual([address]);
    expect(
      addressCandidates({
        id: '01:02:03:04:05:06',
        name: 'GAN12ui',
        address: [1, 1, 1, 1, 1, 1],
        manufacturerData: advertised,
      }),
    ).toEqual([[1, 1, 1, 1, 1, 1], [1, 2, 3, 4, 5, 6], address]);
    expect(addressCandidates({ id: 'ios-id', name: 'QY-QYSC-S-A0E6' })).toEqual([
      [0xcc, 0xa3, 0, 0, 0xa0, 0xe6],
    ]);
  });

  it('never come from a QiYi cube’s advertisement read as GAN’s', () => {
    const device = {
      id: 'x',
      name: 'QY-QYSC-S-A0E6',
      manufacturerData: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    };
    expect(addressCandidates(device)).toEqual([[0xcc, 0xa3, 0, 0, 0xa0, 0xe6]]);
  });
});
