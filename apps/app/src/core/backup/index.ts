/**
 * Export and import of all sessions, solves and drills.
 *
 * - Giro backup (JSON): every column, so a backup restores exactly. Ids are
 *   kept, so importing the same backup twice adds nothing the second time.
 *   Version 2 has the drills; a version 1 file is the same without them.
 * - CSV: one row per solve, for spreadsheets. Export only, and no drills.
 * - csTimer export (JSON): sessions with their solves. Ids are derived from
 *   the data, so re-importing the same file is also a no-op.
 * - CubeTime "JSON (csTimer)" export: the csTimer layout, with the puzzle
 *   one level up and the session names prefixed. CubeTime's CSV has no
 *   penalties, so it is refused with a hint to export JSON instead.
 */
import { DRILL_KINDS, type Drill, type DrillKind } from '../drills/types';
import type { Penalty } from '../format/time';
import { formatSolve } from '../format/time';
import { isPuzzleId, type PuzzleId } from '../scramble';

export type BackupSession = {
  id: string;
  name: string;
  puzzle: string;
  color: string;
  pinned: boolean;
  sort: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
};

export type BackupSolve = {
  id: string;
  sessionId: string;
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  puzzle: string;
  comment: string | null;
  inspectionMs: number | null;
  movesJson: string | null;
  createdAt: number;
  updatedAt: number;
};

export type BackupDrill = Drill;

export type BackupData = {
  sessions: BackupSession[];
  solves: BackupSolve[];
  drills: BackupDrill[];
};

export const BACKUP_FORMAT = 'giro-backup';
export const BACKUP_VERSION = 2;

export function toBackupJson(data: BackupData, exportedAt: number): string {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    sessions: data.sessions,
    solves: data.solves,
    drills: data.drills,
  });
}

/** File name for an export made at `at`: giro-2026-11-27.json */
export function exportFileName(at: number, extension: 'json' | 'csv'): string {
  const date = new Date(at);
  const pad = (number: number) => String(number).padStart(2, '0');
  return `giro-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.${extension}`;
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * One row per solve, oldest first within each session. `time` is the raw
 * time in seconds; `result` is what counts (with +2, or DNF).
 */
export function toCsv(data: BackupData): string {
  const sessionName = new Map(data.sessions.map((session) => [session.id, session.name]));
  const header = ['session', 'puzzle', 'time', 'penalty', 'result', 'date', 'scramble', 'comment'];
  const rows = [...data.solves]
    .sort(
      (first, second) =>
        first.sessionId.localeCompare(second.sessionId) || first.createdAt - second.createdAt,
    )
    .map((solve) =>
      [
        sessionName.get(solve.sessionId) ?? '',
        solve.puzzle,
        (solve.timeMs / 1000).toFixed(3),
        solve.penalty,
        formatSolve(solve.timeMs, solve.penalty, 3),
        new Date(solve.createdAt).toISOString(),
        solve.scramble,
        solve.comment ?? '',
      ]
        .map(csvField)
        .join(','),
    );
  return [header.join(','), ...rows].join('\n') + '\n';
}

export type ImportSource = 'giro' | 'cstimer' | 'cubetime';
export type ParsedImport = BackupData & { source: ImportSource };

export class ImportError extends Error {
  constructor(
    public readonly reason: 'notJson' | 'unknownFormat' | 'newerVersion' | 'cubeTimeCsv',
  ) {
    super(reason);
    this.name = 'ImportError';
  }
}

const PENALTIES = new Set<Penalty>(['none', 'plus2', 'dnf']);
const COLORS = ['blue', 'red', 'green', 'orange', 'yellow', 'white'];
/** The longest id the account's server takes. */
const ID_CHARACTERS = 128;
/** The last moment a date can hold. */
const LAST_DATE = 8.64e15;
/** What a drill can hold: it only has to be plausible. */
const DRILL_LIMITS = {
  caseCharacters: 40,
  scrambleCharacters: 4_000,
  timeMs: 24 * 60 * 60 * 1000,
  turns: 10_000,
  shortest: 100,
};
/** These are trained whole; the others, a case at a time. */
const KINDS_WITHOUT_CASE: readonly DrillKind[] = ['cross', 'f2lFull'];
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** A whole number from 0 to `most`, or null. */
const wholeOrNull = (value: unknown, most: number) =>
  typeof value === 'number' && value >= 0 && Math.round(value) <= most ? Math.round(value) : null;
const isText = (value: unknown, longest: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= longest;
const numberOr = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const stringOr = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const stringOrNull = (value: unknown) => (typeof value === 'string' ? value : null);

/** First line of CubeTime's CSV export, which has no penalty column. */
const CUBETIME_CSV_HEADER = 'Time,Comment,Scramble,Date';

/**
 * Reads a Giro backup, a csTimer export or CubeTime's JSON export. Rows that
 * can't be read are skipped.
 */
export function parseImport(text: string, now: number): ParsedImport {
  if (text.replace(/^\uFEFF/, '').startsWith(CUBETIME_CSV_HEADER)) {
    throw new ImportError('cubeTimeCsv');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportError('notJson');
  }
  if (isObject(json) && json.format === BACKUP_FORMAT) return parseGiro(json, now);
  if (isObject(json) && Object.keys(json).some((key) => /^session\d+$/.test(key))) {
    return parseCsTimer(json);
  }
  throw new ImportError('unknownFormat');
}

/** A session from outside (a backup, the account's server), or null if unreadable. */
export function readSession(value: unknown, now: number): BackupSession | null {
  if (!isObject(value) || !isText(value.id, ID_CHARACTERS)) return null;
  const color = stringOr(value.color, 'blue');
  return {
    id: value.id,
    name: stringOr(value.name, 'Session'),
    puzzle: stringOr(value.puzzle, '333'),
    color: COLORS.includes(color) ? color : 'blue',
    pinned: value.pinned === true,
    sort: numberOr(value.sort),
    archived: value.archived === true,
    createdAt: wholeOrNull(value.createdAt, LAST_DATE) ?? now,
    updatedAt: wholeOrNull(value.updatedAt, LAST_DATE) ?? now,
  };
}

/** A solve from outside, or null if unreadable. */
export function readSolve(value: unknown, now: number): BackupSolve | null {
  if (!isObject(value) || !isText(value.id, ID_CHARACTERS) || typeof value.sessionId !== 'string') {
    return null;
  }
  const timeMs = wholeOrNull(value.timeMs, Number.MAX_SAFE_INTEGER);
  if (timeMs === null) return null;
  return {
    id: value.id,
    sessionId: value.sessionId,
    timeMs,
    penalty: PENALTIES.has(value.penalty as Penalty) ? (value.penalty as Penalty) : 'none',
    scramble: stringOr(value.scramble),
    puzzle: stringOr(value.puzzle, '333'),
    comment: stringOrNull(value.comment),
    inspectionMs: wholeOrNull(value.inspectionMs, Number.MAX_SAFE_INTEGER),
    movesJson: stringOrNull(value.movesJson),
    createdAt: wholeOrNull(value.createdAt, LAST_DATE) ?? now,
    updatedAt: wholeOrNull(value.updatedAt, LAST_DATE) ?? now,
  };
}

/**
 * A drill from outside, or null if unreadable: no drill without a kind this
 * version knows, a time and, when its kind has cases, its case. What only a
 * smart cube or the cross has is dropped when it makes no sense.
 */
export function readDrill(value: unknown, now: number): BackupDrill | null {
  if (!isObject(value) || !isText(value.id, ID_CHARACTERS)) return null;
  const kind = DRILL_KINDS.find((known) => known === value.kind);
  const timeMs = wholeOrNull(value.timeMs, DRILL_LIMITS.timeMs);
  const scramble = stringOr(value.scramble);
  if (!kind || timeMs === null || scramble.length > DRILL_LIMITS.scrambleCharacters) return null;
  const whole = KINDS_WITHOUT_CASE.includes(kind);
  if (!whole && !isText(value.case, DRILL_LIMITS.caseCharacters)) return null;
  return {
    id: value.id,
    kind,
    case: whole ? null : (value.case as string),
    scramble,
    timeMs,
    recognitionMs: wholeOrNull(value.recognitionMs, DRILL_LIMITS.timeMs),
    turns: wholeOrNull(value.turns, DRILL_LIMITS.turns),
    shortest: kind === 'cross' ? wholeOrNull(value.shortest, DRILL_LIMITS.shortest) : null,
    createdAt: wholeOrNull(value.createdAt, LAST_DATE) ?? now,
    updatedAt: wholeOrNull(value.updatedAt, LAST_DATE) ?? now,
  };
}

function parseGiro(json: Record<string, unknown>, now: number): ParsedImport {
  if (numberOr(json.version) > BACKUP_VERSION) throw new ImportError('newerVersion');
  const sessions = (Array.isArray(json.sessions) ? json.sessions : [])
    .map((session) => readSession(session, now))
    .filter((session) => session !== null);
  const sessionIds = new Set(sessions.map((session) => session.id));
  const solves = (Array.isArray(json.solves) ? json.solves : [])
    .map((solve) => readSolve(solve, now))
    .filter((solve) => solve !== null)
    .filter((solve) => sessionIds.has(solve.sessionId));
  const drills = (Array.isArray(json.drills) ? json.drills : [])
    .map((drill) => readDrill(drill, now))
    .filter((drill) => drill !== null);
  return { source: 'giro', sessions, solves, drills };
}

/** csTimer scramble types (also used by CubeTime) → WCA event ids. */
const CSTIMER_PUZZLES = new Map<string, PuzzleId>(
  Object.entries({
    '333': '333',
    '333o': '333',
    '333oh': '333',
    '333ni': '333',
    '333bld': '333',
    '333fm': '333',
    '222so': '222',
    '222o': '222',
    '444wca': '444',
    '444o': '444',
    '444bld': '444',
    '555wca': '555',
    '555bld': '555',
    '666wca': '666',
    '777wca': '777',
    pyrso: 'pyram',
    skbso: 'skewb',
    mgmp: 'minx',
    sqrs: 'sq1',
    clkwca: 'clock',
  }),
);

/** CubeTime names every exported session "CubeTime Export - <name>". */
const CUBETIME_PREFIX = 'CubeTime Export - ';

/** Short stable hash (cyrb53), so the same csTimer data always gets the same ids. */
export function stableId(prefix: string, input: string): string {
  let firstHash = 0xdeadbeef;
  let secondHash = 0x41c6ce57;
  for (let index = 0; index < input.length; index++) {
    const code = input.charCodeAt(index);
    firstHash = Math.imul(firstHash ^ code, 2654435761);
    secondHash = Math.imul(secondHash ^ code, 1597334677);
  }
  firstHash =
    Math.imul(firstHash ^ (firstHash >>> 16), 2246822507) ^
    Math.imul(secondHash ^ (secondHash >>> 13), 3266489909);
  secondHash =
    Math.imul(secondHash ^ (secondHash >>> 16), 2246822507) ^
    Math.imul(firstHash ^ (firstHash >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & secondHash) + (firstHash >>> 0);
  return `${prefix}-${hash.toString(36)}`;
}

function parseCsTimer(json: Record<string, unknown>): ParsedImport {
  // Session names and scramble types live in properties.sessionData, a JSON string.
  let metadata: Record<string, unknown> = {};
  const properties = json.properties;
  if (isObject(properties)) {
    try {
      const raw = properties.sessionData;
      const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (isObject(parsed)) metadata = parsed;
    } catch {
      // Names fall back to "Session N".
    }
  }

  let fromCubeTime = false;
  const sessions: BackupSession[] = [];
  const solves: BackupSolve[] = [];
  const keys = Object.keys(json)
    .filter((key) => /^session\d+$/.test(key))
    .sort((first, second) => Number(first.slice(7)) - Number(second.slice(7)));

  keys.forEach((key, index) => {
    const rows = json[key];
    if (!Array.isArray(rows) || rows.length === 0) return;
    const number = key.slice(7);
    const details = isObject(metadata[number]) ? metadata[number] : {};
    const options = isObject(details.opt) ? details.opt : {};
    let name =
      stringOr(details.name) ||
      (typeof details.name === 'number' ? String(details.name) : '') ||
      `Session ${number}`;
    if (name.startsWith(CUBETIME_PREFIX) && name.length > CUBETIME_PREFIX.length) {
      fromCubeTime = true;
      name = name.slice(CUBETIME_PREFIX.length);
    }
    // csTimer keeps the type in `opt`; CubeTime writes it next to the name.
    const scrambleType = stringOr(options.scrType) || stringOr(details.scrType) || '333';
    const puzzle =
      CSTIMER_PUZZLES.get(scrambleType) ?? (isPuzzleId(scrambleType) ? scrambleType : '333');

    const parsed = rows.flatMap((row): Omit<BackupSolve, 'id' | 'sessionId'>[] => {
      if (!Array.isArray(row) || !Array.isArray(row[0])) return [];
      const [penaltyMs, time] = row[0] as unknown[];
      const timeMs = wholeOrNull(time, Number.MAX_SAFE_INTEGER);
      if (timeMs === null) return [];
      // Without a date (old versions of csTimer), or with one that can't be: from 0.
      const at = wholeOrNull(numberOr(row[3]) * 1000, LAST_DATE) ?? 0;
      return [
        {
          timeMs,
          penalty: penaltyMs === -1 ? 'dnf' : numberOr(penaltyMs) >= 2000 ? 'plus2' : 'none',
          scramble: stringOr(row[1]).trim().split(/\s+/).join(' '),
          puzzle,
          comment: stringOr(row[2]) || null,
          inspectionMs: null,
          movesJson: null,
          createdAt: at,
          updatedAt: at,
        },
      ];
    });
    if (parsed.length === 0) return;
    // CubeTime writes solves in no particular order.
    parsed.sort((first, second) => first.createdAt - second.createdAt);

    const first = parsed[0]!;
    const sessionId = stableId('cst', `${name}|${first.createdAt}|${first.timeMs}`);
    sessions.push({
      id: sessionId,
      name,
      puzzle,
      color: COLORS[index % COLORS.length]!,
      pinned: false,
      sort: index,
      archived: false,
      createdAt: first.createdAt,
      updatedAt: first.createdAt,
    });
    for (const solve of parsed) {
      solves.push({
        ...solve,
        id: stableId('cst', `${sessionId}|${solve.createdAt}|${solve.timeMs}|${solve.scramble}`),
        sessionId,
      });
    }
  });

  return { source: fromCubeTime ? 'cubetime' : 'cstimer', sessions, solves, drills: [] };
}
