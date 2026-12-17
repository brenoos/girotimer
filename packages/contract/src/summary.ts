import { z } from 'zod';

import {
  AnalysisLanguageSchema,
  CaseNameSchema,
  DRILL_KINDS,
  DrillKindSchema,
  PenaltySchema,
  PuzzleIdSchema,
  STAGES,
  STEP_IDS,
  StageSchema,
  StepIdSchema,
} from './lists';

export const CONTRACT_VERSION = 1;

const FiniteNumberSchema = z.number().finite();
const NonNegativeFiniteNumberSchema = z.number().finite().nonnegative();
const NonNegativeIntegerSchema = z.number().int().nonnegative();
const PositiveIntegerSchema = z.number().int().positive();
const PercentageSchema = z.number().int().min(0).max(100);
const UnitIntervalSchema = z.number().finite().min(0).max(1);

/** Result of a WCA window measure (mo3, ao5, ao12, ao50, ao100, ao1000). */
export const MeasureValueSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('valid'),
      timeMs: NonNegativeFiniteNumberSchema,
    })
    .strict(),
  z
    .object({
      status: z.literal('dnf'),
    })
    .strict(),
]);
export type MeasureValue = z.infer<typeof MeasureValueSchema>;

export const MeasureSummarySchema = z
  .object({
    current: MeasureValueSchema,
    best: MeasureValueSchema,
  })
  .strict();
export type MeasureSummary = z.infer<typeof MeasureSummarySchema>;

export const SessionAveragesSchema = z
  .object({
    mo3: MeasureSummarySchema.nullable(),
    ao5: MeasureSummarySchema.nullable(),
    ao12: MeasureSummarySchema.nullable(),
    ao50: MeasureSummarySchema.nullable(),
    ao100: MeasureSummarySchema.nullable(),
    ao1000: MeasureSummarySchema.nullable(),
  })
  .strict();
export type SessionAverages = z.infer<typeof SessionAveragesSchema>;

export const SessionConsistencySchema = z
  .object({
    coefficientOfVariation: NonNegativeFiniteNumberSchema.nullable(),
    interquartileRangeMs: NonNegativeFiniteNumberSchema,
    percentile10Ms: NonNegativeFiniteNumberSchema,
    percentile25Ms: NonNegativeFiniteNumberSchema,
    percentile75Ms: NonNegativeFiniteNumberSchema,
    percentile90Ms: NonNegativeFiniteNumberSchema,
    dnfRate: UnitIntervalSchema,
    plusTwoRate: UnitIntervalSchema,
  })
  .strict();
export type SessionConsistency = z.infer<typeof SessionConsistencySchema>;

export const RecentSolveSummarySchema = z
  .object({
    timeMs: NonNegativeFiniteNumberSchema.nullable(),
    penalty: PenaltySchema,
  })
  .strict();
export type RecentSolveSummary = z.infer<typeof RecentSolveSummarySchema>;

export const SessionTrendSchema = z
  .object({
    windowSize: NonNegativeIntegerSchema,
    recentMeanMs: NonNegativeFiniteNumberSchema.nullable(),
    previousMeanMs: NonNegativeFiniteNumberSchema.nullable(),
    deltaMs: FiniteNumberSchema.nullable(),
    recentSolves: z.array(RecentSolveSummarySchema).max(20),
  })
  .strict();
export type SessionTrend = z.infer<typeof SessionTrendSchema>;

export const SessionSummarySchema = z
  .object({
    totalCount: NonNegativeIntegerSchema,
    validCount: NonNegativeIntegerSchema,
    dnfCount: NonNegativeIntegerSchema,
    plusTwoCount: NonNegativeIntegerSchema,
    bestMs: NonNegativeFiniteNumberSchema.nullable(),
    worstMs: NonNegativeFiniteNumberSchema.nullable(),
    meanMs: NonNegativeFiniteNumberSchema.nullable(),
    medianMs: NonNegativeFiniteNumberSchema.nullable(),
    standardDeviationMs: NonNegativeFiniteNumberSchema.nullable(),
    consistency: SessionConsistencySchema.nullable(),
    averages: SessionAveragesSchema,
    trend: SessionTrendSchema,
  })
  .strict();
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const StageSpreadSchema = z
  .object({
    lowMs: NonNegativeFiniteNumberSchema,
    lowerMs: NonNegativeFiniteNumberSchema,
    medianMs: NonNegativeFiniteNumberSchema,
    upperMs: NonNegativeFiniteNumberSchema,
    highMs: NonNegativeFiniteNumberSchema,
  })
  .strict();
export type StageSpread = z.infer<typeof StageSpreadSchema>;

export const StageMetricsSchema = z
  .object({
    stage: StageSchema,
    meanMs: NonNegativeFiniteNumberSchema,
    percentage: PercentageSchema,
    bestMs: NonNegativeFiniteNumberSchema.nullable(),
    skipCount: NonNegativeIntegerSchema,
    spread: StageSpreadSchema.nullable(),
  })
  .strict();
export type StageMetrics = z.infer<typeof StageMetricsSchema>;

export const StepMetricsSchema = z
  .object({
    step: StepIdSchema,
    recognitionMs: NonNegativeFiniteNumberSchema,
    executionMs: NonNegativeFiniteNumberSchema,
  })
  .strict();
export type StepMetrics = z.infer<typeof StepMetricsSchema>;

export const CrossLengthMetricsSchema = z
  .object({
    shortestTurns: NonNegativeIntegerSchema,
    count: PositiveIntegerSchema,
    meanTurns: NonNegativeFiniteNumberSchema,
    meanTimeMs: NonNegativeFiniteNumberSchema,
  })
  .strict();
export type CrossLengthMetrics = z.infer<typeof CrossLengthMetricsSchema>;

export const CrossEfficiencySchema = z
  .object({
    meanTimeMs: NonNegativeFiniteNumberSchema,
    meanTurns: NonNegativeFiniteNumberSchema.nullable(),
    meanShortestTurns: NonNegativeFiniteNumberSchema.nullable(),
    meanExtraTurns: FiniteNumberSchema.nullable(),
    byShortestLength: z.array(CrossLengthMetricsSchema).max(9),
  })
  .strict();
export type CrossEfficiency = z.infer<typeof CrossEfficiencySchema>;

export const SlowCaseMetricsSchema = z
  .object({
    caseName: CaseNameSchema,
    count: PositiveIntegerSchema,
    meanMs: NonNegativeFiniteNumberSchema,
  })
  .strict();
export type SlowCaseMetrics = z.infer<typeof SlowCaseMetricsSchema>;

export const DrillKindMetricsSchema = z
  .object({
    kind: DrillKindSchema,
    count: PositiveIntegerSchema,
    meanMs: NonNegativeFiniteNumberSchema,
    bestMs: NonNegativeFiniteNumberSchema,
    recognitionMs: NonNegativeFiniteNumberSchema.nullable(),
    executionMs: NonNegativeFiniteNumberSchema.nullable(),
  })
  .strict();
export type DrillKindMetrics = z.infer<typeof DrillKindMetricsSchema>;

export const DrilledCaseMetricsSchema = z
  .object({
    caseName: CaseNameSchema,
    count: PositiveIntegerSchema,
    meanMs: NonNegativeFiniteNumberSchema,
    bestMs: NonNegativeFiniteNumberSchema,
    recognitionMs: NonNegativeFiniteNumberSchema.nullable(),
    executionMs: NonNegativeFiniteNumberSchema.nullable(),
  })
  .strict();
export type DrilledCaseMetrics = z.infer<typeof DrilledCaseMetricsSchema>;

export const DrillsSummarySchema = z
  .object({
    totalCount: NonNegativeIntegerSchema,
    byKind: z.array(DrillKindMetricsSchema).max(DRILL_KINDS.length),
    byCase: z.array(DrilledCaseMetricsSchema).max(30),
  })
  .strict();
export type DrillsSummary = z.infer<typeof DrillsSummarySchema>;

export const SmartCubeSummarySchema = z
  .object({
    analyzedCount: PositiveIntegerSchema,
    meanMs: NonNegativeFiniteNumberSchema,
    stages: z.array(StageMetricsSchema).length(STAGES.length),
    steps: z.array(StepMetricsSchema).length(STEP_IDS.length),
    pausesMs: NonNegativeFiniteNumberSchema,
    pausePercentage: PercentageSchema,
    longestPauseStep: StepIdSchema.nullable(),
    meanTurns: NonNegativeFiniteNumberSchema,
    turnsPerSecond: NonNegativeFiniteNumberSchema,
    crossEfficiency: CrossEfficiencySchema.nullable(),
    slowestCases: z.array(SlowCaseMetricsSchema).max(20),
    drills: DrillsSummarySchema,
  })
  .strict();
export type SmartCubeSummary = z.infer<typeof SmartCubeSummarySchema>;

/**
 * Privacy-preserving summary sent by the app to the AI backend.
 * Contains only numbers, booleans, nulls, and closed-list identifiers — never free text.
 */
export const AnalysisSummarySchema = z
  .object({
    version: z.literal(CONTRACT_VERSION),
    language: AnalysisLanguageSchema,
    puzzle: PuzzleIdSchema,
    session: SessionSummarySchema,
    smartCube: SmartCubeSummarySchema.nullable(),
  })
  .strict();
export type AnalysisSummary = z.infer<typeof AnalysisSummarySchema>;
