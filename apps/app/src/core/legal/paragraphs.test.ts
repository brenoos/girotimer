import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { paragraphs } from './paragraphs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('paragraphs', () => {
  it('joins the lines a text was wrapped at', () => {
    const text = [
      '  The GNU General Public License is a free, copyleft license for',
      'software and other kinds of works.',
      '',
      '  Next one.',
    ].join('\n');
    expect(paragraphs(text)).toEqual([
      [
        'The GNU General Public License is a free, copyleft license for software and other kinds of works.',
      ],
      ['Next one.'],
    ]);
  });

  it('keeps short lines apart', () => {
    const text = [
      'gan-web-bluetooth (https://github.com/afedotov/gan-web-bluetooth)',
      'Copyright (c) Andy Fedotov, https://github.com/afedotov',
      '  src/core/smartTimer/gan.ts: the GAN timers’ protocol.',
      '  src/core/smartCube/gan*.ts: the GAN cubes’ protocol, generations 2 to 4.',
    ].join('\n');
    expect(paragraphs(text)).toEqual([
      [
        'gan-web-bluetooth (https://github.com/afedotov/gan-web-bluetooth)',
        'Copyright (c) Andy Fedotov, https://github.com/afedotov',
        'src/core/smartTimer/gan.ts: the GAN timers’ protocol.',
        'src/core/smartCube/gan*.ts: the GAN cubes’ protocol, generations 2 to 4.',
      ],
    ]);
  });

  it('loses no word of the license or the notices', () => {
    for (const path of ['../../../../../LICENSE', '../../../public/third-party.txt']) {
      const text = read(path);
      const words = (value: string) => value.split(/\s+/).filter(Boolean);
      expect(words(paragraphs(text).flat().join(' '))).toEqual(words(text));
    }
  });
});
