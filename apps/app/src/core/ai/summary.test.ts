import {
  ANALYSIS_LANGUAGES,
  AnalysisSummarySchema,
  CASE_NAMES,
  DRILL_KINDS as CONTRACT_DRILL_KINDS,
  F2L_CASE_NAMES,
  OLL_CASE_NAMES,
  PLL_CASE_NAMES,
  PUZZLE_IDS as CONTRACT_PUZZLE_IDS,
  STAGES as CONTRACT_STAGES,
  STEP_IDS as CONTRACT_STEP_IDS,
} from '@giro/contract';
import { describe, expect, it } from 'vitest';

import { analyze } from '../cube/analysis';
import { CASES, caseNamed, casesOf } from '../cube/cases';
import { toHands, toMovesJson } from '../cube/moves';
import { applied, inverted, parseMoves, SOLVED, type Move } from '../cube/state';
import { STAGES as CORE_STAGES, STEP_IDS as CORE_STEP_IDS, type TimedMove } from '../cube/types';
import { DRILL_KINDS as CORE_DRILL_KINDS, type Drill } from '../drills/types';
import { supportedLanguages } from '../language';
import { PUZZLE_IDS as CORE_PUZZLE_IDS } from '../scramble';
import { buildAnalysisSummary, MAXIMUM_SMART_CUBE_SOLVES, type SummarySolveInput } from './summary';

function createCfopSolve(options: {
  ollName: string | null;
  pllName: string | null;
  stepIntervalMs: number;
  penalty?: 'none' | 'plus2' | 'dnf';
  createdAt?: number;
}): SummarySolveInput {
  const parts: (readonly Move[])[] = [
    parseMoves("F' U' B2 R D F'")!,
    parseMoves("R U R'")!,
    parseMoves("U L' U L")!,
    parseMoves("U2 R' U' R")!,
    parseMoves("U L U' L'")!,
  ];
  if (options.ollName !== null) parts.push(caseNamed(options.ollName)!.algorithm);
  if (options.pllName !== null) parts.push(caseNamed(options.pllName)!.algorithm);

  const handsMoves = parts.flat();
  const rawMoves = toHands(handsMoves, 'U');
  const scrambleMoves = inverted(rawMoves);
  const timedMoves: TimedMove[] = rawMoves.map((move, index) => ({
    move,
    at: index * options.stepIntervalMs,
  }));
  const analysis = analyze(applied(SOLVED, scrambleMoves), timedMoves);
  const movesJson = toMovesJson({
    version: 1,
    device: 'gan',
    moves: timedMoves,
    analysis,
  });

  return {
    timeMs: analysis.duration,
    penalty: options.penalty ?? 'none',
    scramble: scrambleMoves.join(' '),
    movesJson,
    createdAt: options.createdAt ?? 1_700_000_000_000,
  };
}

describe('contract and core closed-list parity', () => {
  it('matches every closed list 1-to-1 with core definitions', () => {
    expect(CONTRACT_PUZZLE_IDS).toEqual(CORE_PUZZLE_IDS);
    expect(ANALYSIS_LANGUAGES).toEqual(supportedLanguages);
    expect(CONTRACT_STAGES).toEqual(CORE_STAGES);
    expect(CONTRACT_STEP_IDS).toEqual(CORE_STEP_IDS);
    expect(CONTRACT_DRILL_KINDS).toEqual(CORE_DRILL_KINDS);
    expect(F2L_CASE_NAMES).toEqual(casesOf('f2l').map(({ name }) => name));
    expect(OLL_CASE_NAMES).toEqual(casesOf('oll').map(({ name }) => name));
    expect(PLL_CASE_NAMES).toEqual(casesOf('pll').map(({ name }) => name));
    expect(CASE_NAMES).toEqual(CASES.map(({ name }) => name));
  });
});

describe('buildAnalysisSummary', () => {
  it('handles an empty session', () => {
    const summary = buildAnalysisSummary({
      language: 'en-US',
      session: { puzzle: '333' },
      solves: [],
    });

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    expect(summary.session.totalCount).toBe(0);
    expect(summary.session.validCount).toBe(0);
    expect(summary.session.dnfCount).toBe(0);
    expect(summary.session.plusTwoCount).toBe(0);
    expect(summary.session.bestMs).toBeNull();
    expect(summary.session.worstMs).toBeNull();
    expect(summary.session.meanMs).toBeNull();
    expect(summary.session.medianMs).toBeNull();
    expect(summary.session.standardDeviationMs).toBeNull();
    expect(summary.session.consistency).toBeNull();
    expect(summary.session.averages).toEqual({
      mo3: null,
      ao5: null,
      ao12: null,
      ao50: null,
      ao100: null,
      ao1000: null,
    });
    expect(summary.session.trend).toEqual({
      windowSize: 0,
      recentMeanMs: null,
      previousMeanMs: null,
      deltaMs: null,
      recentSolves: [],
    });
    expect(summary.smartCube).toBeNull();
  });

  it('handles an all-DNF session', () => {
    const solves: SummarySolveInput[] = Array.from({ length: 6 }, (_, index) => ({
      timeMs: 12_000 + index * 200,
      penalty: 'dnf',
    }));

    const summary = buildAnalysisSummary({
      language: 'pt-BR',
      session: { puzzle: '333' },
      solves,
    });

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    expect(summary.session.totalCount).toBe(6);
    expect(summary.session.validCount).toBe(0);
    expect(summary.session.dnfCount).toBe(6);
    expect(summary.session.bestMs).toBeNull();
    expect(summary.session.meanMs).toBeNull();
    expect(summary.session.consistency).toBeNull();
    expect(summary.session.averages.ao5).toEqual({
      current: { status: 'dnf' },
      best: { status: 'dnf' },
    });
    expect(summary.session.trend.recentSolves).toHaveLength(6);
    expect(summary.session.trend.recentSolves.every((solve) => solve.timeMs === null)).toBe(true);
    expect(summary.smartCube).toBeNull();
  });

  it('computes mo3 and ao5 for 666 sessions without smartCube data', () => {
    const solves: SummarySolveInput[] = [
      { timeMs: 140_000, penalty: 'none' },
      { timeMs: 138_000, penalty: 'plus2' },
      { timeMs: 145_000, penalty: 'none' },
      { timeMs: 135_000, penalty: 'none' },
      { timeMs: 142_000, penalty: 'none' },
    ];

    const summary = buildAnalysisSummary({
      language: 'pt-BR',
      session: { puzzle: '666' },
      solves,
    });

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    expect(summary.puzzle).toBe('666');
    expect(summary.session.averages.mo3).not.toBeNull();
    expect(summary.session.averages.mo3!.current).toEqual({
      status: 'valid',
      timeMs: (145_000 + 135_000 + 142_000) / 3,
    });
    expect(summary.session.averages.ao5).not.toBeNull();
    expect(summary.session.plusTwoCount).toBe(1);
    expect(summary.smartCube).toBeNull();
  });

  it('builds valid summaries for 444, minx, and every WCA puzzle', () => {
    const solves: SummarySolveInput[] = [
      { timeMs: 42_000, penalty: 'none' },
      { timeMs: 40_500, penalty: 'none' },
      { timeMs: 41_200, penalty: 'plus2' },
      { timeMs: 39_800, penalty: 'none' },
      { timeMs: 40_100, penalty: 'none' },
    ];

    const fourByFour = buildAnalysisSummary({
      language: 'en-US',
      session: { puzzle: '444' },
      solves,
    });
    expect(AnalysisSummarySchema.parse(fourByFour)).toEqual(fourByFour);
    expect(fourByFour.session.averages.mo3).toBeNull();
    expect(fourByFour.session.averages.ao5).not.toBeNull();
    expect(fourByFour.smartCube).toBeNull();

    const megaminx = buildAnalysisSummary({
      language: 'pt-BR',
      session: { puzzle: 'minx' },
      solves,
    });
    expect(AnalysisSummarySchema.parse(megaminx)).toEqual(megaminx);
    expect(megaminx.session.averages.mo3).toBeNull();
    expect(megaminx.smartCube).toBeNull();

    for (const puzzle of CORE_PUZZLE_IDS) {
      const summary = buildAnalysisSummary({
        language: 'en-US',
        session: { puzzle },
        solves,
      });
      expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
      expect(summary.puzzle).toBe(puzzle);
      expect(summary.smartCube).toBeNull();
      if (puzzle === '666' || puzzle === '777') {
        expect(summary.session.averages.mo3).not.toBeNull();
      } else {
        expect(summary.session.averages.mo3).toBeNull();
      }
    }
  });

  it('builds a 333 summary without smart cube data including trend and consistency', () => {
    const times = [
      15_000, 14_800, 14_600, 14_500, 14_200, 14_000, 13_800, 13_600, 13_400, 13_200, 13_000,
      12_800,
    ];
    const solves: SummarySolveInput[] = times.map((timeMs) => ({ timeMs, penalty: 'none' }));

    const summary = buildAnalysisSummary({
      language: 'en-US',
      session: { puzzle: '333' },
      solves,
    });

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    expect(summary.session.totalCount).toBe(12);
    expect(summary.session.averages.ao5).not.toBeNull();
    expect(summary.session.averages.ao12).not.toBeNull();
    expect(summary.session.consistency).not.toBeNull();
    expect(summary.session.trend.windowSize).toBe(6);
    expect(summary.session.trend.deltaMs).toBeLessThan(0);
    expect(summary.smartCube).toBeNull();
  });

  it('builds a 333 CFOP summary with movesJson, +2, skips, excluded DNF, and drills', () => {
    const solves: SummarySolveInput[] = [
      createCfopSolve({ ollName: 'OLL 33', pllName: 'PLL T', stepIntervalMs: 120, createdAt: 100 }),
      createCfopSolve({
        ollName: 'OLL 33',
        pllName: 'PLL T',
        stepIntervalMs: 130,
        penalty: 'plus2',
        createdAt: 200,
      }),
      createCfopSolve({ ollName: 'OLL 33', pllName: 'PLL T', stepIntervalMs: 110, createdAt: 300 }),
      // OLL skip solve
      createCfopSolve({ ollName: null, pllName: 'PLL Y', stepIntervalMs: 140, createdAt: 400 }),
      // DNF solve with movesJson must be excluded from smartCube stage metrics
      createCfopSolve({
        ollName: 'OLL 27',
        pllName: 'PLL Aa',
        stepIntervalMs: 250,
        penalty: 'dnf',
        createdAt: 500,
      }),
    ];

    const drills: Drill[] = [
      {
        id: 'drill-1',
        kind: 'pll',
        case: 'PLL T',
        scramble: "R U R' U'",
        timeMs: 1900,
        recognitionMs: 500,
        turns: 14,
        shortest: null,
        createdAt: 100,
        updatedAt: 100,
      },
      {
        id: 'drill-2',
        kind: 'pll',
        case: 'PLL T',
        scramble: "R U R' U'",
        timeMs: 1700,
        recognitionMs: 400,
        turns: 14,
        shortest: null,
        createdAt: 200,
        updatedAt: 200,
      },
      {
        id: 'drill-3',
        kind: 'cross',
        case: null,
        scramble: "F R U'",
        timeMs: 1400,
        recognitionMs: null,
        turns: 6,
        shortest: 5,
        createdAt: 300,
        updatedAt: 300,
      },
      {
        id: 'drill-4',
        kind: 'f2lFull',
        case: null,
        scramble: "R U2 R'",
        timeMs: 5400,
        recognitionMs: null,
        turns: 30,
        shortest: null,
        createdAt: 400,
        updatedAt: 400,
      },
    ];

    const summary = buildAnalysisSummary({
      language: 'pt-BR',
      session: { puzzle: '333' },
      solves,
      drills,
    });

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    expect(summary.session.totalCount).toBe(5);
    expect(summary.session.validCount).toBe(4);
    expect(summary.session.dnfCount).toBe(1);
    expect(summary.session.plusTwoCount).toBe(1);

    expect(summary.smartCube).not.toBeNull();
    const smartCube = summary.smartCube!;
    expect(smartCube.analyzedCount).toBe(4);
    expect(smartCube.stages).toHaveLength(4);
    expect(smartCube.steps).toHaveLength(7);

    const ollStage = smartCube.stages.find((stage) => stage.stage === 'oll')!;
    expect(ollStage.skipCount).toBe(1);

    expect(smartCube.crossEfficiency).not.toBeNull();
    expect(smartCube.crossEfficiency!.meanShortestTurns).toBeGreaterThan(0);
    expect(smartCube.crossEfficiency!.byShortestLength.length).toBeGreaterThan(0);

    expect(smartCube.slowestCases.map(({ caseName }) => caseName)).toContain('PLL T');
    expect(smartCube.slowestCases.map(({ caseName }) => caseName)).toContain('OLL 33');
    expect(smartCube.slowestCases.map(({ caseName }) => caseName)).not.toContain('OLL 27');

    expect(smartCube.drills.totalCount).toBe(4);
    expect(smartCube.drills.byKind.map(({ kind }) => kind)).toEqual(['cross', 'f2lFull', 'pll']);
    expect(smartCube.drills.byCase).toEqual([
      {
        caseName: 'PLL T',
        count: 2,
        meanMs: 1800,
        bestMs: 1700,
        recognitionMs: 450,
        executionMs: 1350,
      },
    ]);
  });

  it('reads only the latest smart cube solves of a session with thousands', () => {
    const solveCount = 5000;
    const olderSolve = createCfopSolve({
      ollName: 'OLL 27',
      pllName: 'PLL T',
      stepIntervalMs: 100,
    });
    const latestSolve = createCfopSolve({
      ollName: 'OLL 21',
      pllName: 'PLL Ua',
      stepIntervalMs: 50,
    });
    const latestDnf: SummarySolveInput = { ...latestSolve, penalty: 'dnf' };
    const latestTyped: SummarySolveInput = { timeMs: 9000, penalty: 'none', createdAt: solveCount };
    const solves: SummarySolveInput[] = [];
    for (let index = 0; index < solveCount - MAXIMUM_SMART_CUBE_SOLVES; index++) {
      solves.push({ ...olderSolve, createdAt: index });
    }
    for (let index = solves.length; index < solveCount; index++) {
      solves.push({ ...latestSolve, createdAt: index });
    }
    // Neither takes a place among the latest: one has no turns, the other is a DNF.
    solves.push(latestTyped, latestDnf);

    const startedAt = performance.now();
    const summary = buildAnalysisSummary({
      language: 'en-US',
      session: { puzzle: '333' },
      solves,
    });
    const elapsedMs = performance.now() - startedAt;

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    // The session's own figures still take every solve.
    expect(summary.session.totalCount).toBe(solveCount + 2);
    expect(summary.session.dnfCount).toBe(1);

    const smartCube = summary.smartCube!;
    expect(smartCube.analyzedCount).toBe(MAXIMUM_SMART_CUBE_SOLVES);
    // Only the latest ones: nothing of the older solves, twice as slow and of other cases.
    expect(smartCube.meanMs).toBe(latestSolve.timeMs);
    expect(smartCube.meanMs).not.toBe(olderSolve.timeMs);
    const slowestNames = smartCube.slowestCases.map(({ caseName }) => caseName);
    expect(slowestNames).toContain('OLL 21');
    expect(slowestNames).toContain('PLL Ua');
    expect(slowestNames).not.toContain('OLL 27');
    expect(slowestNames).not.toContain('PLL T');
    for (const slowCase of smartCube.slowestCases) {
      expect(slowCase.count).toBeLessThanOrEqual(MAXIMUM_SMART_CUBE_SOLVES);
    }
    const crossCount = smartCube.crossEfficiency!.byShortestLength.reduce(
      (total, row) => total + row.count,
      0,
    );
    expect(crossCount).toBe(MAXIMUM_SMART_CUBE_SOLVES);

    // Generous: it takes a fraction of this, and reading all 5000 took many times more.
    expect(elapsedMs).toBeLessThan(5000);
  });

  it('never leaks privacy canaries from session, solves, drills, or unknown cases', () => {
    const canaries = {
      sessionName: 'CANARY_SESSION_NAME_9481',
      sessionId: 'CANARY_SESSION_ID_7723',
      solveId: 'CANARY_SOLVE_ID_5104',
      solveComment: 'CANARY_SOLVE_COMMENT_3390',
      solveScramble: 'CANARY_SOLVE_SCRAMBLE_6612',
      drillId: 'CANARY_DRILL_ID_2287',
      drillScramble: 'CANARY_DRILL_SCRAMBLE_8841',
      unknownCase: 'CANARY_UNKNOWN_CASE_4419',
      crossCaseInjection: 'CANARY_CROSS_CASE_1192',
    };

    const cfopSolve = createCfopSolve({
      ollName: 'OLL 33',
      pllName: 'PLL T',
      stepIntervalMs: 120,
    });

    const tamperedMovesJson = cfopSolve.movesJson!.replace('"T"', `"${canaries.unknownCase}"`);

    const sessionWithCanaries = {
      id: canaries.sessionId,
      name: canaries.sessionName,
      puzzle: '333' as const,
      color: 'blue' as const,
      pinned: false,
      sort: 0,
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
    };

    const solvesWithCanaries = [
      {
        ...cfopSolve,
        id: canaries.solveId,
        sessionId: canaries.sessionId,
        puzzle: '333',
        comment: canaries.solveComment,
        inspectionMs: null,
        updatedAt: 1000,
      },
      {
        id: `${canaries.solveId}_2`,
        sessionId: canaries.sessionId,
        timeMs: 11_500,
        penalty: 'none' as const,
        scramble: canaries.solveScramble,
        puzzle: '333',
        comment: canaries.solveComment,
        inspectionMs: null,
        movesJson: tamperedMovesJson,
        createdAt: 2000,
        updatedAt: 2000,
      },
    ];

    const drillsWithCanaries: Drill[] = [
      {
        id: canaries.drillId,
        kind: 'oll',
        case: canaries.unknownCase,
        scramble: canaries.drillScramble,
        timeMs: 1800,
        recognitionMs: 500,
        turns: 10,
        shortest: null,
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: `${canaries.drillId}_cross`,
        kind: 'cross',
        case: canaries.crossCaseInjection,
        scramble: canaries.drillScramble,
        timeMs: 1500,
        recognitionMs: null,
        turns: 6,
        shortest: 5,
        createdAt: 1100,
        updatedAt: 1100,
      },
      {
        id: `${canaries.drillId}_valid`,
        kind: 'pll',
        case: 'PLL T',
        scramble: canaries.drillScramble,
        timeMs: 2100,
        recognitionMs: 600,
        turns: 14,
        shortest: null,
        createdAt: 1200,
        updatedAt: 1200,
      },
    ];

    const summary = buildAnalysisSummary({
      language: 'en-US',
      session: sessionWithCanaries,
      solves: solvesWithCanaries,
      drills: drillsWithCanaries,
    });

    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
    const serialized = JSON.stringify(summary);
    for (const canary of Object.values(canaries)) {
      expect(serialized).not.toContain(canary);
    }
    expect(summary.smartCube!.analyzedCount).toBe(1);
    expect(summary.smartCube!.drills.totalCount).toBe(2);
    expect(summary.smartCube!.drills.byCase.map(({ caseName }) => caseName)).toEqual(['PLL T']);
  });
});
