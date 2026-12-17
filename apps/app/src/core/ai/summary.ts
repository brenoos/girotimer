import {
  AnalysisSummarySchema,
  CASE_NAMES,
  CONTRACT_VERSION,
  DRILL_KINDS,
  type AnalysisLanguage,
  type AnalysisSummary,
  type CaseName,
  type CrossEfficiency,
  type DrillKindMetrics,
  type DrilledCaseMetrics,
  type DrillsSummary,
  type MeasureSummary,
  type MeasureValue,
  type PuzzleId,
  type RecentSolveSummary,
  type SessionAverages,
  type SessionConsistency,
  type SessionTrend,
  type SlowCaseMetrics,
  type SmartCubeSummary,
  type StageMetrics,
} from '@giro/contract';

import { caseNamed, type CaseKind } from '../cube/cases';
import { readMovesJson } from '../cube/moves';
import { crossFigures, entriesOf, statisticsOf, triesOf, type Try } from '../drills/records';
import type { DrillKind } from '../drills/types';
import type { Penalty } from '../format/time';
import { DNF, solveValue } from '../stats/averages';
import { measuresFor } from '../stats/measures';
import { median, quantile } from '../stats/series';
import { computeSessionStats } from '../stats/session';
import { slowestCases, stagedSolve, summarize, type StagedSolve } from '../stats/stages';

const MAXIMUM_RECENT_SOLVES = 20;
/**
 * How many smart cube solves are read, the latest ones. Reading one costs its
 * whole list of turns (parsed, analyzed again when its analysis is old) and a
 * search for its shortest cross, and the summary is built in one go on the
 * JavaScript thread: thousands of them would hold it for seconds on a phone.
 * The summary is a sample of how the person solves now, so the latest are
 * enough: 200 is four times the widest range the Stats screen shows (50), has
 * about 800 pairs and 200 last layers to rank the slowest cases, and reads in
 * a few milliseconds in Node, so it stays short where Hermes is many times
 * slower. The session's own figures (count, averages, trend) still take
 * every solve.
 */
export const MAXIMUM_SMART_CUBE_SOLVES = 200;
const MAXIMUM_SLOWEST_CASES = 12;
const MAXIMUM_DRILLED_CASES = 30;
const CASE_KINDS: readonly CaseKind[] = ['f2l', 'oll', 'pll'];
const KNOWN_CASE_NAMES = new Set<string>(CASE_NAMES);

export type SummarySessionInput = {
  puzzle: PuzzleId;
};

export type SummarySolveInput = {
  timeMs: number;
  penalty: Penalty;
  scramble?: string | null;
  movesJson?: string | null;
  createdAt?: number;
};

export type SummaryDrillInput = {
  kind: DrillKind;
  case: string | null;
  timeMs: number;
  recognitionMs: number | null;
  turns: number | null;
  shortest: number | null;
  createdAt: number;
};

export type BuildAnalysisSummaryInput = {
  language: AnalysisLanguage;
  session: SummarySessionInput;
  /** Solves in chronological order (oldest first). */
  solves: readonly SummarySolveInput[];
  /** Optional training drills (used when smart-cube CFOP solves are present). */
  drills?: readonly SummaryDrillInput[];
};

function asKnownCaseName(name: string | null | undefined): CaseName | null {
  if (typeof name !== 'string') return null;
  return KNOWN_CASE_NAMES.has(name) ? (name as CaseName) : null;
}

function isNonNegativeFinite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isNonNegativeInteger(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function meanOfValues(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}

function toMeasureValue(value: number): MeasureValue {
  return value === DNF || !Number.isFinite(value)
    ? { status: 'dnf' }
    : { status: 'valid', timeMs: value };
}

function readMeasureSummary(
  current: Record<string, number | null>,
  bestAverages: Record<string, { value: number } | null>,
  name: string,
): MeasureSummary | null {
  const currentValue = current[name];
  const bestAverage = bestAverages[name];
  if (currentValue === undefined || currentValue === null || !bestAverage) return null;
  return {
    current: toMeasureValue(currentValue),
    best: toMeasureValue(bestAverage.value),
  };
}

function buildAverages(
  current: Record<string, number | null>,
  bestAverages: Record<string, { value: number } | null>,
): SessionAverages {
  return {
    mo3: readMeasureSummary(current, bestAverages, 'mo3'),
    ao5: readMeasureSummary(current, bestAverages, 'ao5'),
    ao12: readMeasureSummary(current, bestAverages, 'ao12'),
    ao50: readMeasureSummary(current, bestAverages, 'ao50'),
    ao100: readMeasureSummary(current, bestAverages, 'ao100'),
    ao1000: readMeasureSummary(current, bestAverages, 'ao1000'),
  };
}

function buildConsistency(
  validValues: readonly number[],
  totalCount: number,
  dnfCount: number,
  plusTwoCount: number,
  mean: number | null,
  standardDeviation: number | null,
): SessionConsistency | null {
  if (validValues.length === 0) return null;
  const percentile10Ms = quantile(validValues, 0.1)!;
  const percentile25Ms = quantile(validValues, 0.25)!;
  const percentile75Ms = quantile(validValues, 0.75)!;
  const percentile90Ms = quantile(validValues, 0.9)!;
  const coefficientOfVariation =
    mean !== null && mean > 0 && standardDeviation !== null ? standardDeviation / mean : null;

  return {
    coefficientOfVariation,
    interquartileRangeMs: Math.max(0, percentile75Ms - percentile25Ms),
    percentile10Ms,
    percentile25Ms,
    percentile75Ms,
    percentile90Ms,
    dnfRate: totalCount > 0 ? dnfCount / totalCount : 0,
    plusTwoRate: totalCount > 0 ? plusTwoCount / totalCount : 0,
  };
}

function buildTrend(
  solves: readonly SummarySolveInput[],
  validValues: readonly number[],
): SessionTrend {
  const recentSolves: RecentSolveSummary[] = solves.slice(-MAXIMUM_RECENT_SOLVES).map((solve) => {
    const effectiveTime = solveValue(solve);
    return {
      timeMs: effectiveTime === DNF ? null : effectiveTime,
      penalty: solve.penalty,
    };
  });

  if (validValues.length === 0) {
    return {
      windowSize: 0,
      recentMeanMs: null,
      previousMeanMs: null,
      deltaMs: null,
      recentSolves,
    };
  }

  if (validValues.length === 1) {
    return {
      windowSize: 1,
      recentMeanMs: validValues[0]!,
      previousMeanMs: null,
      deltaMs: null,
      recentSolves,
    };
  }

  const windowSize = Math.min(MAXIMUM_RECENT_SOLVES, Math.floor(validValues.length / 2));
  const recentMeanMs = meanOfValues(validValues.slice(-windowSize));
  const previousMeanMs = meanOfValues(validValues.slice(-windowSize * 2, -windowSize));

  return {
    windowSize,
    recentMeanMs,
    previousMeanMs,
    deltaMs: recentMeanMs - previousMeanMs,
    recentSolves,
  };
}

function sanitizeDrillTries(drills: readonly SummaryDrillInput[]): Try[] {
  const tries: Try[] = [];
  for (const drill of drills) {
    if (!isNonNegativeFinite(drill.timeMs)) continue;
    const isCaseDrill = drill.kind === 'f2l' || drill.kind === 'oll' || drill.kind === 'pll';
    const caseName =
      isCaseDrill && drill.case !== null && caseNamed(drill.case)?.kind === drill.kind
        ? asKnownCaseName(drill.case)
        : null;
    if (isCaseDrill && caseName === null) continue;

    tries.push({
      kind: drill.kind,
      case: caseName,
      timeMs: drill.timeMs,
      recognitionMs: isNonNegativeFinite(drill.recognitionMs) ? drill.recognitionMs : null,
      turns: isNonNegativeInteger(drill.turns) ? drill.turns : null,
      shortest: isNonNegativeInteger(drill.shortest) ? drill.shortest : null,
      createdAt: Number.isFinite(drill.createdAt) ? drill.createdAt : 0,
    });
  }
  return tries;
}

function buildDrillsSummary(drills: readonly SummaryDrillInput[]): DrillsSummary {
  const sanitized = sanitizeDrillTries(drills);
  const byKind: DrillKindMetrics[] = [];

  for (const kind of DRILL_KINDS) {
    const kindTries = sanitized.filter((entry) => entry.kind === kind);
    const kindStatistics = statisticsOf(kindTries);
    if (kindStatistics === null) continue;
    byKind.push({
      kind,
      count: kindStatistics.count,
      meanMs: kindStatistics.mean,
      bestMs: kindStatistics.best,
      recognitionMs: kindStatistics.recognition,
      executionMs: kindStatistics.execution,
    });
  }

  const byCase: DrilledCaseMetrics[] = [];
  for (const caseKind of CASE_KINDS) {
    const kindTries = sanitized.filter((entry) => entry.kind === caseKind);
    for (const entry of entriesOf(caseKind, kindTries)) {
      if (entry.statistics === null) continue;
      const caseName = asKnownCaseName(entry.name);
      if (caseName === null) continue;
      byCase.push({
        caseName,
        count: entry.statistics.count,
        meanMs: entry.statistics.mean,
        bestMs: entry.statistics.best,
        recognitionMs: entry.statistics.recognition,
        executionMs: entry.statistics.execution,
      });
    }
  }

  byCase.sort(
    (first, second) =>
      second.meanMs - first.meanMs ||
      second.count - first.count ||
      first.caseName.localeCompare(second.caseName),
  );

  return {
    totalCount: sanitized.length,
    byKind,
    byCase: byCase.slice(0, MAXIMUM_DRILLED_CASES),
  };
}

function buildCrossEfficiency(solveTries: readonly Try[]): CrossEfficiency | null {
  const figures = crossFigures(solveTries);
  if (figures === null) return null;
  return {
    meanTimeMs: figures.mean,
    meanTurns: figures.turns,
    meanShortestTurns: figures.shortest,
    meanExtraTurns:
      figures.turns !== null && figures.shortest !== null ? figures.turns - figures.shortest : null,
    byShortestLength: figures.rows.map((row) => ({
      shortestTurns: row.shortest,
      count: row.count,
      meanTurns: row.turns,
      meanTimeMs: row.mean,
    })),
  };
}

function buildSmartCubeSummary(
  puzzle: PuzzleId,
  solves: readonly SummarySolveInput[],
  drills: readonly SummaryDrillInput[],
): SmartCubeSummary | null {
  if (puzzle !== '333') return null;

  // Only the latest `MAXIMUM_SMART_CUBE_SOLVES` with turns are read (see the
  // constant), from the newest back; one that can't be read still counts, so
  // the work has a ceiling whatever is stored.
  const latestStagedSolves: StagedSolve[] = [];
  const latestTries: Try[][] = [];
  let readCount = 0;

  for (
    let index = solves.length - 1;
    index >= 0 && readCount < MAXIMUM_SMART_CUBE_SOLVES;
    index--
  ) {
    const solve = solves[index]!;
    const movesJson = solve.movesJson ?? null;
    if (movesJson === null || solve.penalty === 'dnf') continue;
    readCount++;

    // Read once, for the stages and the tries alike.
    const scramble = solve.scramble ?? null;
    const moves = readMovesJson(movesJson, scramble);
    const staged = moves && stagedSolve(moves.analysis);
    if (moves === null || staged === null) continue;
    latestStagedSolves.push(staged);
    latestTries.push(triesOf(moves, scramble, solve.createdAt ?? index));
  }

  // Back to oldest first, as the statistics expect.
  const stagedSolves = latestStagedSolves.reverse();
  const solveTries: Try[] = [];
  for (const tries of latestTries.reverse()) {
    for (const entry of tries) solveTries.push(entry);
  }

  const stageSummary = summarize(stagedSolves);
  if (stageSummary === null) return null;

  const stages: StageMetrics[] = stageSummary.stages.map((stageEntry) => {
    let skipCount = 0;
    for (const staged of stagedSolves) {
      if (staged.skipped[stageEntry.stage]) skipCount++;
    }
    return {
      stage: stageEntry.stage,
      meanMs: stageEntry.mean,
      percentage: Math.min(100, Math.max(0, stageEntry.percentage)),
      bestMs: stageEntry.best,
      skipCount,
      spread: stageEntry.spread
        ? {
            lowMs: stageEntry.spread.low,
            lowerMs: stageEntry.spread.lower,
            medianMs: stageEntry.spread.median,
            upperMs: stageEntry.spread.upper,
            highMs: stageEntry.spread.high,
          }
        : null,
    };
  });

  const slowest: SlowCaseMetrics[] = [];
  for (const entry of slowestCases(stagedSolves, MAXIMUM_SLOWEST_CASES)) {
    const caseName = asKnownCaseName(entry.name);
    if (caseName === null) continue;
    slowest.push({
      caseName,
      count: entry.count,
      meanMs: entry.mean,
    });
  }

  return {
    analyzedCount: stageSummary.count,
    meanMs: stageSummary.mean,
    stages,
    steps: stageSummary.steps.map((stepEntry) => ({
      step: stepEntry.step,
      recognitionMs: stepEntry.recognition,
      executionMs: stepEntry.execution,
    })),
    pausesMs: stageSummary.pauses,
    pausePercentage: Math.min(100, Math.max(0, stageSummary.pausePercentage)),
    longestPauseStep: stageSummary.longestPause,
    meanTurns: stageSummary.turns,
    turnsPerSecond: stageSummary.turnsPerSecond,
    crossEfficiency: buildCrossEfficiency(solveTries),
    slowestCases: slowest,
    drills: buildDrillsSummary(drills),
  };
}

/**
 * Builds a privacy-preserving `AnalysisSummary` from session solves and optional drills.
 * Reuses pure core statistics and validates the output against `AnalysisSummarySchema`.
 *
 * It runs in one go: the session's figures are cheap and the smart cube's solves
 * are capped (`MAXIMUM_SMART_CUBE_SOLVES`). What is left without a ceiling of its
 * own is the cross's table, made once by the first solve with turns: a screen
 * makes it in slices before calling (`prepareCross(budgetMs)`, as `useTries` does).
 */
export function buildAnalysisSummary({
  language,
  session,
  solves,
  drills = [],
}: BuildAnalysisSummaryInput): AnalysisSummary {
  const measures = measuresFor(session.puzzle, true);
  const sessionStatistics = computeSessionStats(solves, measures);

  let dnfCount = 0;
  let plusTwoCount = 0;
  const validValues: number[] = [];

  for (const solve of solves) {
    if (solve.penalty === 'dnf') {
      dnfCount++;
      continue;
    }
    if (solve.penalty === 'plus2') plusTwoCount++;
    validValues.push(solveValue(solve));
  }

  const summary: AnalysisSummary = {
    version: CONTRACT_VERSION,
    language,
    puzzle: session.puzzle,
    session: {
      totalCount: sessionStatistics.count,
      validCount: sessionStatistics.validCount,
      dnfCount,
      plusTwoCount,
      bestMs: sessionStatistics.best,
      worstMs: sessionStatistics.worst,
      meanMs: sessionStatistics.mean,
      medianMs: median(validValues),
      standardDeviationMs: sessionStatistics.standardDeviation,
      consistency: buildConsistency(
        validValues,
        sessionStatistics.count,
        dnfCount,
        plusTwoCount,
        sessionStatistics.mean,
        sessionStatistics.standardDeviation,
      ),
      averages: buildAverages(sessionStatistics.current, sessionStatistics.bestAverages),
      trend: buildTrend(solves, validValues),
    },
    smartCube: buildSmartCubeSummary(session.puzzle, solves, drills),
  };

  return AnalysisSummarySchema.parse(summary);
}
