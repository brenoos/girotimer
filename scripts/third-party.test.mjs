import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (/** @type {string} */ file) =>
  readFileSync(new URL(`../apps/app/${file}`, import.meta.url), 'utf8');

const notices = read('public/third-party.txt');

it('names every library the app depends on', () => {
  const { dependencies } = JSON.parse(read('package.json'));
  const names = notices.split(/[\s,()]+/);
  const missing = Object.keys(dependencies).filter(
    (name) => !name.startsWith('@giro/') && !names.includes(name),
  );
  expect(missing).toEqual([]);
});

it('has the text of each license it names', () => {
  expect(notices).toContain(
    'Permission is hereby granted, free of charge, to any person obtaining a copy\nof this software',
  );
  expect(notices).toContain('SIL OPEN FONT LICENSE Version 1.1');
  expect(notices).toContain('THE FONT SOFTWARE IS PROVIDED "AS IS"');
  expect(notices).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  expect(notices).toContain('END OF TERMS AND CONDITIONS');
});
