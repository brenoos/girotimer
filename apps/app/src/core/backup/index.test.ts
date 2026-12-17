import { describe, expect, it } from 'vitest';

import { DRILL_KINDS } from '../drills/types';

import {
  exportFileName,
  ImportError,
  parseImport,
  readDrill,
  stableId,
  toBackupJson,
  toCsv,
  type BackupData,
  type BackupDrill,
} from './index';

const data: BackupData = {
  sessions: [
    {
      id: 's1',
      name: 'Main, "fast"',
      puzzle: '333',
      color: 'blue',
      pinned: true,
      sort: 0,
      archived: false,
      createdAt: 1_000,
      updatedAt: 2_000,
    },
  ],
  solves: [
    {
      id: 'b',
      sessionId: 's1',
      timeMs: 12_345,
      penalty: 'plus2',
      scramble: "R U R'",
      puzzle: '333',
      comment: 'line one\nline two',
      inspectionMs: 9_000,
      movesJson: null,
      createdAt: Date.UTC(2026, 10, 27, 12),
      updatedAt: Date.UTC(2026, 10, 27, 12),
    },
    {
      id: 'a',
      sessionId: 's1',
      timeMs: 9_870,
      penalty: 'dnf',
      scramble: 'F2',
      puzzle: '333',
      comment: null,
      inspectionMs: null,
      movesJson: null,
      createdAt: Date.UTC(2026, 10, 27, 11),
      updatedAt: Date.UTC(2026, 10, 27, 11),
    },
  ],
  drills: [
    {
      id: 'd1',
      kind: 'pll',
      case: 'PLL Aa',
      scramble: "R U R'",
      timeMs: 1_830,
      recognitionMs: 420,
      turns: 9,
      shortest: null,
      createdAt: 3_000,
      updatedAt: 4_000,
    },
    {
      id: 'd2',
      kind: 'cross',
      case: null,
      scramble: 'F2 D',
      timeMs: 2_500,
      recognitionMs: null,
      turns: null,
      shortest: 6,
      createdAt: 3_500,
      updatedAt: 3_500,
    },
  ],
};

describe('Giro backup', () => {
  it('round-trips every field', () => {
    const parsed = parseImport(toBackupJson(data, 5_000), 0);
    expect(parsed.source).toBe('giro');
    expect(parsed.sessions).toEqual(data.sessions);
    expect(parsed.solves).toEqual(data.solves);
  });

  it('skips solves without a session and fixes unknown values', () => {
    const json = JSON.stringify({
      format: 'giro-backup',
      version: 1,
      sessions: [{ id: 's1', name: 'A' }],
      solves: [
        { id: 'x', sessionId: 'missing', timeMs: 1 },
        { id: 'y', sessionId: 's1', timeMs: 1500.4, penalty: 'weird' },
        { id: 'z', sessionId: 's1', timeMs: 'nope' },
      ],
    });
    const parsed = parseImport(json, 42);
    expect(parsed.sessions[0]).toMatchObject({ id: 's1', puzzle: '333', createdAt: 42 });
    expect(parsed.solves).toHaveLength(1);
    expect(parsed.solves[0]).toMatchObject({ id: 'y', timeMs: 1500, penalty: 'none' });
  });

  it('skips what the account’s server or a date can’t hold', () => {
    const solve = { sessionId: 's1', timeMs: 1_500 };
    // 1e999 reads as Infinity.
    const json = `{"format":"giro-backup","version":1,
      "sessions":[{"id":"s1","createdAt":1e300,"updatedAt":-5},{"id":"${'x'.repeat(129)}"}],
      "solves":[{"id":"endless","sessionId":"s1","timeMs":1e999},
        ${JSON.stringify({ ...solve, id: 'x'.repeat(129) })},
        ${JSON.stringify({ ...solve, id: 'dated', createdAt: 1e300, updatedAt: 1.4, inspectionMs: -1 })}]}`;
    const parsed = parseImport(json, 42);
    expect(parsed.sessions).toHaveLength(1);
    expect(parsed.sessions[0]).toMatchObject({ createdAt: 42, updatedAt: 42 });
    expect(parsed.solves).toHaveLength(1);
    expect(parsed.solves[0]).toMatchObject({
      id: 'dated',
      createdAt: 42,
      updatedAt: 1,
      inspectionMs: null,
    });
    expect(() => toCsv(parsed)).not.toThrow();
  });

  it('rejects other files', () => {
    expect(() => parseImport('not json', 0)).toThrow(ImportError);
    expect(() => parseImport('{"hello":1}', 0)).toThrow('unknownFormat');
    expect(() => parseImport('{"format":"giro-backup","version":99}', 0)).toThrow('newerVersion');
  });
});

describe('drills in a backup', () => {
  const [pll, cross] = data.drills as [BackupDrill, BackupDrill];
  const read = (fields: object) => readDrill({ ...pll, ...fields }, 42);

  it('round-trips every field, as version 2', () => {
    const json = toBackupJson(data, 5_000);
    expect(JSON.parse(json)).toMatchObject({ format: 'giro-backup', version: 2 });
    expect(parseImport(json, 0)).toEqual({ source: 'giro', ...data });
  });

  it('are none in a version 1 file, which still imports', () => {
    const { sessions, solves } = data;
    const json = JSON.stringify({ format: 'giro-backup', version: 1, sessions, solves });
    expect(parseImport(json, 0)).toEqual({ source: 'giro', sessions, solves, drills: [] });
  });

  it('refuses a version from the future', () => {
    const json = toBackupJson(data, 0).replace('"version":2', '"version":3');
    expect(() => parseImport(json, 0)).toThrow('newerVersion');
  });

  it.each([{ drills: 'x' }, { drills: {} }, { drills: null }, { drills: [null, 1, 'x', [], {}] }])(
    'skips what is not a drill: %j',
    (fields) => {
      const json = JSON.stringify({ ...JSON.parse(toBackupJson(data, 0)), ...fields });
      const parsed = parseImport(json, 0);
      expect(parsed.drills).toEqual([]);
      expect(parsed.solves).toHaveLength(2);
    },
  );

  it('need no session, and are kept with none', () => {
    const json = toBackupJson({ ...data, sessions: [], solves: [] }, 0);
    expect(parseImport(json, 0).drills).toEqual(data.drills);
  });

  it('are none in other apps’ files', () => {
    expect(parseImport('{"session1":[[[0,1000],"R","",1]]}', 0).drills).toEqual([]);
  });

  it('stay out of the spreadsheet', () => {
    expect(toCsv(data)).toBe(toCsv({ ...data, drills: [] }));
  });

  it.each(DRILL_KINDS)('reads a %s', (kind) => {
    const whole = kind === 'cross' || kind === 'f2lFull';
    const drill = { ...pll, kind, case: whole ? null : 'Case' };
    expect(readDrill(drill, 0)).toEqual(drill);
  });

  it.each([
    ['not an object', null],
    ['a list', []],
    ['no id', { ...pll, id: undefined }],
    ['an empty id', { ...pll, id: '' }],
    ['a long id', { ...pll, id: 'x'.repeat(129) }],
    ['a numeric id', { ...pll, id: 1 }],
    ['an unknown kind', { ...pll, kind: 'zbll' }],
    ['no kind', { ...pll, kind: undefined }],
    ['a kind that objects have', { ...pll, kind: 'constructor' }],
    ['no case', { ...pll, case: null }],
    ['an empty case', { ...pll, case: '' }],
    ['a long case', { ...pll, case: 'x'.repeat(41) }],
    ['a numeric case', { ...pll, case: 9 }],
    ['no time', { ...pll, timeMs: undefined }],
    ['a text time', { ...pll, timeMs: '10' }],
    ['a negative time', { ...pll, timeMs: -1 }],
    ['an endless time', { ...pll, timeMs: Infinity }],
    ['a time that is no number', { ...pll, timeMs: NaN }],
    ['a time of more than a day', { ...pll, timeMs: 86_400_001 }],
    ['a huge scramble', { ...pll, scramble: 'x'.repeat(4_001) }],
  ])('refuses %s', (_, value) => {
    expect(readDrill(value, 0)).toBeNull();
  });

  it('accepts the most it can hold', () => {
    const most = {
      id: 'x'.repeat(128),
      case: 'x'.repeat(40),
      scramble: 'x'.repeat(4_000),
      timeMs: 86_400_000,
      recognitionMs: 86_400_000,
      turns: 10_000,
    };
    expect(read(most)).toEqual({ ...pll, ...most });
    expect(readDrill({ ...cross, shortest: 100 }, 0)).toEqual({ ...cross, shortest: 100 });
  });

  it('keeps whole numbers', () => {
    expect(read({ timeMs: 1_830.4, recognitionMs: 419.6 })).toEqual(pll);
    expect(read({ timeMs: 0, recognitionMs: 0, turns: 0 })).toMatchObject({
      timeMs: 0,
      recognitionMs: 0,
      turns: 0,
    });
  });

  it.each([-1, 1e9, NaN, Infinity, '4', true, undefined, {}])(
    'drops %s where a smart cube or the cross would have written a number',
    (value) => {
      const numbers = { recognitionMs: value, turns: value, shortest: value };
      expect(readDrill({ ...cross, ...numbers }, 0)).toMatchObject({
        recognitionMs: null,
        turns: null,
        shortest: null,
      });
    },
  );

  it('drops the shortest of what is not a cross, and the case of what has none', () => {
    expect(read({ shortest: 6 })!.shortest).toBeNull();
    expect(readDrill({ ...cross, case: 'PLL Aa' }, 0)!.case).toBeNull();
    expect(readDrill({ ...cross, kind: 'f2lFull', case: 'x' }, 0)).toMatchObject({
      case: null,
      shortest: null,
    });
  });

  it.each([undefined, 'x', -1, NaN, 9e15])('dates as now what says %s', (date) => {
    expect(read({ createdAt: date, updatedAt: date })).toMatchObject({
      createdAt: 42,
      updatedAt: 42,
    });
  });

  it('reads a missing scramble as none, and leaves out what it does not know', () => {
    expect(read({ scramble: 5, extra: 1 })).toEqual({ ...pll, scramble: '' });
  });
});

describe('CSV export', () => {
  it('writes one escaped row per solve, oldest first', () => {
    const lines = toCsv(data).trimEnd().split('\n');
    expect(lines[0]).toBe('session,puzzle,time,penalty,result,date,scramble,comment');
    expect(lines[1]).toBe('"Main, ""fast""",333,9.870,dnf,DNF,2026-11-27T11:00:00.000Z,F2,');
    expect(lines[2]).toBe(
      `"Main, ""fast""",333,12.345,plus2,14.345+,2026-11-27T12:00:00.000Z,R U R',"line one`,
    );
    expect(lines[3]).toBe('line two"');
  });

  it('names files by date', () => {
    expect(exportFileName(new Date(2026, 0, 5).getTime(), 'csv')).toBe('giro-2026-01-05.csv');
  });
});

describe('csTimer import', () => {
  const cstimer = JSON.stringify({
    session1: [
      [[0, 10_230], "R U R' U'", '', 1_700_000_000],
      [[2000, 11_000], 'F2 B2', 'nice', 1_700_000_100],
      [[-1, 9_000], 'D', '', 1_700_000_200],
      ['garbage'],
    ],
    session2: [],
    session3: [[[0, 61_000], '(0,5)/ (-3,3)/', '', 1_700_000_300]],
    properties: {
      sessionData: JSON.stringify({
        '1': { name: 'OH', opt: {} },
        '3': { name: 7, opt: { scrType: 'sqrs' } },
      }),
    },
  });

  it('reads sessions, penalties, puzzles and dates', () => {
    const parsed = parseImport(cstimer, 0);
    expect(parsed.source).toBe('cstimer');
    expect(parsed.sessions.map((session) => [session.name, session.puzzle])).toEqual([
      ['OH', '333'],
      ['7', 'sq1'],
    ]);
    expect(parsed.solves.map((solve) => [solve.timeMs, solve.penalty])).toEqual([
      [10_230, 'none'],
      [11_000, 'plus2'],
      [9_000, 'dnf'],
      [61_000, 'none'],
    ]);
    expect(parsed.solves[1]).toMatchObject({
      comment: 'nice',
      createdAt: 1_700_000_100_000,
      sessionId: parsed.sessions[0]!.id,
    });
  });

  it('dates from 0 what has no date, or one that can’t be', () => {
    const rows = [
      [[0, 9_000], 'R', ''],
      [[0, 9_100], 'U', '', 1e15],
      [[0, 9_200], 'F', '', -1],
    ];
    const parsed = parseImport(JSON.stringify({ session1: rows }), 42);
    expect(parsed.solves.map((solve) => solve.createdAt)).toEqual([0, 0, 0]);
    expect(() => toCsv(parsed)).not.toThrow();
  });

  it.each(['toString', 'constructor', '__proto__'])(
    'takes %s for no puzzle it knows',
    (scrType) => {
      const json = JSON.stringify({
        session1: [[[0, 9_000], 'R', '', 1]],
        properties: { sessionData: JSON.stringify({ '1': { name: 'A', opt: { scrType } } }) },
      });
      expect(parseImport(json, 0).sessions[0]!.puzzle).toBe('333');
    },
  );

  it('gives the same ids on every import', () => {
    const first = parseImport(cstimer, 0);
    const second = parseImport(cstimer, 1);
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
    expect(ids(second.sessions)).toEqual(ids(first.sessions));
    expect(ids(second.solves)).toEqual(ids(first.solves));
    expect(new Set(ids(first.solves)).size).toBe(first.solves.length);
  });

  it('hashes stably', () => {
    expect(stableId('cst', 'abc')).toBe(stableId('cst', 'abc'));
    expect(stableId('cst', 'abc')).not.toBe(stableId('cst', 'abd'));
  });
});

describe('CubeTime import', () => {
  // The shape of CubeTime's "JSON (csTimer)" export (ExportViewModel.swift).
  const cubetime = JSON.stringify({
    session1: [
      [[0, 125_400], '3Rw U2', '', 1_700_000_500],
      [[-1, 130_000], '3Fw2 R', 'pop', 1_700_000_100],
    ],
    session2: [[[2000, 4_210], "R U R'", '', 1_700_000_900]],
    properties: {
      sessionData: JSON.stringify({
        '1': { name: 'CubeTime Export - Big cubes', scrType: '666wca' },
        '2': { name: 'CubeTime Export - 2x2', scrType: '222so' },
      }),
    },
  });

  it('reads the puzzle next to the name and drops the prefix', () => {
    const parsed = parseImport(cubetime, 0);
    expect(parsed.source).toBe('cubetime');
    expect(parsed.sessions.map((session) => [session.name, session.puzzle])).toEqual([
      ['Big cubes', '666'],
      ['2x2', '222'],
    ]);
  });

  it('orders solves by date and keeps penalties', () => {
    const parsed = parseImport(cubetime, 0);
    expect(parsed.solves.map((solve) => [solve.timeMs, solve.penalty])).toEqual([
      [130_000, 'dnf'],
      [125_400, 'none'],
      [4_210, 'plus2'],
    ]);
  });

  it('refuses the CSV export, which has no penalties', () => {
    const csv = 'Time,Comment,Scramble,Date\n12.34,"",R U,2024-02-19 08:12:33 +0000';
    expect(() => parseImport(csv, 0)).toThrow('cubeTimeCsv');
  });
});
