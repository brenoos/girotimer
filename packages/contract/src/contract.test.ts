import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ANALYSIS_ERROR_CODES,
  ANALYSIS_LANGUAGES,
  AnalysisDiagnosisSchema,
  AnalysisErrorCodeSchema,
  AnalysisLanguageSchema,
  AnalysisResponseSchema,
  AnalysisSummarySchema,
  ApiErrorSchema,
  CASE_NAMES,
  CaseNameSchema,
  CONTRACT_VERSION,
  CreateAnalysisAcceptedSchema,
  CreateAnalysisRequestSchema,
  DRILL_KINDS,
  DrillKindSchema,
  F2L_CASE_NAMES,
  F2lCaseNameSchema,
  OLL_CASE_NAMES,
  OllCaseNameSchema,
  PLL_CASE_NAMES,
  PllCaseNameSchema,
  PUZZLE_IDS,
  PuzzleIdSchema,
  STAGES,
  STEP_IDS,
  StageSchema,
  StepIdSchema,
  type AnalysisDiagnosis,
  type AnalysisSummary,
} from './index';

function sampleSummaryWithoutSmartCube(): AnalysisSummary {
  return {
    version: CONTRACT_VERSION,
    language: 'pt-BR',
    puzzle: '333',
    session: {
      totalCount: 12,
      validCount: 11,
      dnfCount: 1,
      plusTwoCount: 2,
      bestMs: 9840,
      worstMs: 14520,
      meanMs: 11980,
      medianMs: 11850,
      standardDeviationMs: 1120,
      consistency: {
        coefficientOfVariation: 1120 / 11980,
        interquartileRangeMs: 1400,
        percentile10Ms: 10200,
        percentile25Ms: 11100,
        percentile75Ms: 12500,
        percentile90Ms: 13600,
        dnfRate: 1 / 12,
        plusTwoRate: 2 / 12,
      },
      averages: {
        mo3: null,
        ao5: {
          current: { status: 'valid', timeMs: 11750 },
          best: { status: 'valid', timeMs: 11120 },
        },
        ao12: {
          current: { status: 'valid', timeMs: 12010 },
          best: { status: 'valid', timeMs: 12010 },
        },
        ao50: null,
        ao100: null,
        ao1000: null,
      },
      trend: {
        windowSize: 5,
        recentMeanMs: 11650,
        previousMeanMs: 12210,
        deltaMs: -560,
        recentSolves: [
          { timeMs: 11200, penalty: 'none' },
          { timeMs: 13400, penalty: 'plus2' },
          { timeMs: null, penalty: 'dnf' },
        ],
      },
    },
    smartCube: null,
  };
}

function sampleSummaryWithSmartCube(): AnalysisSummary {
  return {
    ...sampleSummaryWithoutSmartCube(),
    language: 'en-US',
    smartCube: {
      analyzedCount: 10,
      meanMs: 11800,
      stages: [
        {
          stage: 'cross',
          meanMs: 1600,
          percentage: 14,
          bestMs: 1100,
          skipCount: 0,
          spread: { lowMs: 1100, lowerMs: 1300, medianMs: 1550, upperMs: 1850, highMs: 2100 },
        },
        {
          stage: 'f2l',
          meanMs: 6200,
          percentage: 53,
          bestMs: 5100,
          skipCount: 0,
          spread: { lowMs: 5100, lowerMs: 5600, medianMs: 6150, upperMs: 6700, highMs: 7300 },
        },
        {
          stage: 'oll',
          meanMs: 1900,
          percentage: 16,
          bestMs: 1400,
          skipCount: 1,
          spread: { lowMs: 1400, lowerMs: 1650, medianMs: 1950, upperMs: 2200, highMs: 2500 },
        },
        {
          stage: 'pll',
          meanMs: 2100,
          percentage: 17,
          bestMs: 1500,
          skipCount: 0,
          spread: { lowMs: 1500, lowerMs: 1800, medianMs: 2050, upperMs: 2350, highMs: 2700 },
        },
      ],
      steps: [
        { step: 'cross', recognitionMs: 0, executionMs: 1600 },
        { step: 'pair1', recognitionMs: 620, executionMs: 1080 },
        { step: 'pair2', recognitionMs: 510, executionMs: 1010 },
        { step: 'pair3', recognitionMs: 490, executionMs: 990 },
        { step: 'pair4', recognitionMs: 450, executionMs: 1050 },
        { step: 'oll', recognitionMs: 680, executionMs: 1220 },
        { step: 'pll', recognitionMs: 750, executionMs: 1350 },
      ],
      pausesMs: 3500,
      pausePercentage: 30,
      longestPauseStep: 'pll',
      meanTurns: 58.4,
      turnsPerSecond: 4.95,
      crossEfficiency: {
        meanTimeMs: 1600,
        meanTurns: 7.4,
        meanShortestTurns: 5.5,
        meanExtraTurns: 1.9,
        byShortestLength: [
          { shortestTurns: 5, count: 5, meanTurns: 6.8, meanTimeMs: 1450 },
          { shortestTurns: 6, count: 5, meanTurns: 8, meanTimeMs: 1750 },
        ],
      },
      slowestCases: [
        { caseName: 'PLL Gd', count: 4, meanMs: 2850 },
        { caseName: 'OLL 55', count: 3, meanMs: 2420 },
      ],
      drills: {
        totalCount: 15,
        byKind: [
          {
            kind: 'pll',
            count: 10,
            meanMs: 2200,
            bestMs: 1650,
            recognitionMs: 650,
            executionMs: 1550,
          },
          {
            kind: 'cross',
            count: 5,
            meanMs: 1500,
            bestMs: 1100,
            recognitionMs: null,
            executionMs: null,
          },
        ],
        byCase: [
          {
            caseName: 'PLL Gd',
            count: 6,
            meanMs: 2450,
            bestMs: 1950,
            recognitionMs: 720,
            executionMs: 1730,
          },
        ],
      },
    },
  };
}

function sampleDiagnosis(): AnalysisDiagnosis {
  return {
    headline: 'Cut F2L lookahead pauses and drill slow G-perms to break sub-11.',
    overview:
      'Pauses make up 30% of your solve time, with PLL recognition and first-pair transition leading the delay.',
    strengths: ['Consistent cross execution averaging 1.60s.'],
    bottlenecks: [
      {
        severity: 'high',
        title: 'Long pauses before PLL execution',
        explanation: 'PLL averages 0.75s of recognition, with PLL Gd standing out at 2.85s.',
        stage: 'pll',
        step: 'pll',
        cases: ['PLL Gd'],
      },
      {
        severity: 'medium',
        title: 'First F2L pair transition',
        explanation: 'Pair 1 pauses average 0.62s right after cross completion.',
        stage: 'f2l',
        step: 'pair1',
        cases: [],
      },
    ],
    recommendations: [
      {
        title: 'Drill G-perms for faster recognition',
        action: 'Run 20 focused reps of PLL Gd emphasizing two-sided recognition.',
        drillKind: 'pll',
        cases: ['PLL Gd'],
      },
    ],
    nextGoal: 'Bring overall pause share below 25% over the next 50 solves.',
  };
}

/** Walks a JSON Schema object and collects any unconstrained `type: "string"` nodes. */
function findFreeStringPaths(node: unknown, currentPath = '$'): string[] {
  if (typeof node !== 'object' || node === null) return [];
  const record = node as Record<string, unknown>;
  const paths: string[] = [];

  if (record.type === 'string' && !Array.isArray(record.enum) && typeof record.const !== 'string') {
    paths.push(currentPath);
  }

  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        paths.push(...findFreeStringPaths(item, `${currentPath}.${key}[${index}]`));
      });
    } else if (typeof value === 'object' && value !== null) {
      paths.push(...findFreeStringPaths(value, `${currentPath}.${key}`));
    }
  }

  return paths;
}

describe('closed lists', () => {
  it('exposes the exact expected counts for every closed list', () => {
    expect(PUZZLE_IDS).toHaveLength(11);
    expect(ANALYSIS_LANGUAGES).toEqual(['en-US', 'pt-BR']);
    expect(STAGES).toEqual(['cross', 'f2l', 'oll', 'pll']);
    expect(STEP_IDS).toEqual(['cross', 'pair1', 'pair2', 'pair3', 'pair4', 'oll', 'pll']);
    expect(DRILL_KINDS).toEqual(['cross', 'f2l', 'f2lFull', 'oll', 'pll']);
    expect(F2L_CASE_NAMES).toHaveLength(41);
    expect(OLL_CASE_NAMES).toHaveLength(57);
    expect(PLL_CASE_NAMES).toHaveLength(21);
    expect(CASE_NAMES).toHaveLength(119);
    expect(new Set(CASE_NAMES).size).toBe(119);
  });

  it('validates known values and rejects out-of-list values', () => {
    for (const puzzle of PUZZLE_IDS) expect(PuzzleIdSchema.parse(puzzle)).toBe(puzzle);
    expect(PuzzleIdSchema.safeParse('333oh').success).toBe(false);

    for (const language of ANALYSIS_LANGUAGES)
      expect(AnalysisLanguageSchema.parse(language)).toBe(language);
    expect(AnalysisLanguageSchema.safeParse('es-ES').success).toBe(false);

    for (const stage of STAGES) expect(StageSchema.parse(stage)).toBe(stage);
    expect(StageSchema.safeParse('ll').success).toBe(false);

    for (const step of STEP_IDS) expect(StepIdSchema.parse(step)).toBe(step);
    expect(StepIdSchema.safeParse('pair5').success).toBe(false);

    for (const kind of DRILL_KINDS) expect(DrillKindSchema.parse(kind)).toBe(kind);
    expect(DrillKindSchema.safeParse('lastLayer').success).toBe(false);

    expect(F2lCaseNameSchema.safeParse('F2L 1').success).toBe(true);
    expect(F2lCaseNameSchema.safeParse('F2L 41').success).toBe(true);
    expect(F2lCaseNameSchema.safeParse('F2L 0').success).toBe(false);
    expect(F2lCaseNameSchema.safeParse('F2L 42').success).toBe(false);

    expect(OllCaseNameSchema.safeParse('OLL 1').success).toBe(true);
    expect(OllCaseNameSchema.safeParse('OLL 57').success).toBe(true);
    expect(OllCaseNameSchema.safeParse('OLL 0').success).toBe(false);
    expect(OllCaseNameSchema.safeParse('OLL 58').success).toBe(false);

    expect(PllCaseNameSchema.safeParse('PLL Aa').success).toBe(true);
    expect(PllCaseNameSchema.safeParse('PLL Z').success).toBe(true);
    expect(PllCaseNameSchema.safeParse('Aa').success).toBe(false);
    expect(PllCaseNameSchema.safeParse('PLL X').success).toBe(false);

    expect(CaseNameSchema.safeParse('F2L 9').success).toBe(true);
    expect(CaseNameSchema.safeParse('OLL 33').success).toBe(true);
    expect(CaseNameSchema.safeParse('PLL T').success).toBe(true);
    expect(CaseNameSchema.safeParse('arbitrary free text').success).toBe(false);
  });
});

describe('AnalysisSummarySchema', () => {
  it('contains zero unconstrained string fields anywhere in its JSON schema', () => {
    const jsonSchema = z.toJSONSchema(AnalysisSummarySchema);
    expect(findFreeStringPaths(jsonSchema)).toEqual([]);
  });

  it('accepts valid summaries without and with smartCube data', () => {
    expect(AnalysisSummarySchema.parse(sampleSummaryWithoutSmartCube())).toEqual(
      sampleSummaryWithoutSmartCube(),
    );
    expect(AnalysisSummarySchema.parse(sampleSummaryWithSmartCube())).toEqual(
      sampleSummaryWithSmartCube(),
    );
  });

  it('accepts DNF window averages and mo3 for 666', () => {
    const summary: AnalysisSummary = {
      ...sampleSummaryWithoutSmartCube(),
      puzzle: '666',
      session: {
        ...sampleSummaryWithoutSmartCube().session,
        averages: {
          mo3: {
            current: { status: 'dnf' },
            best: { status: 'valid', timeMs: 145_200 },
          },
          ao5: {
            current: { status: 'dnf' },
            best: { status: 'dnf' },
          },
          ao12: null,
          ao50: null,
          ao100: null,
          ao1000: null,
        },
      },
    };
    expect(AnalysisSummarySchema.parse(summary)).toEqual(summary);
  });

  it('rejects extra fields via strict object validation at root and nested levels', () => {
    const base = sampleSummaryWithSmartCube();

    expect(AnalysisSummarySchema.safeParse({ ...base, sessionName: 'My Main' }).success).toBe(
      false,
    );
    expect(AnalysisSummarySchema.safeParse({ ...base, comment: 'felt locked up' }).success).toBe(
      false,
    );
    expect(AnalysisSummarySchema.safeParse({ ...base, scramble: "R U R' U'" }).success).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: { ...base.session, sessionName: 'Secret' },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: {
          ...base.session,
          trend: {
            ...base.session.trend,
            recentSolves: [{ timeMs: 10_000, penalty: 'none', comment: 'leak' }],
          },
        },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        smartCube: {
          ...base.smartCube!,
          deviceAddress: 'AA:BB:CC:DD:EE:FF',
        },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        smartCube: {
          ...base.smartCube!,
          drills: {
            ...base.smartCube!.drills,
            extra: 1,
          },
        },
      }).success,
    ).toBe(false);
  });

  it('rejects out-of-list case names in smartCube sections', () => {
    const base = sampleSummaryWithSmartCube();

    for (const invalidCase of ['OLL 58', 'Aa', 'F2L 0', 'Custom Case']) {
      expect(
        AnalysisSummarySchema.safeParse({
          ...base,
          smartCube: {
            ...base.smartCube!,
            slowestCases: [{ caseName: invalidCase, count: 3, meanMs: 2500 }],
          },
        }).success,
      ).toBe(false);

      expect(
        AnalysisSummarySchema.safeParse({
          ...base,
          smartCube: {
            ...base.smartCube!,
            drills: {
              ...base.smartCube!.drills,
              byCase: [
                {
                  caseName: invalidCase,
                  count: 2,
                  meanMs: 2000,
                  bestMs: 1800,
                  recognitionMs: 500,
                  executionMs: 1500,
                },
              ],
            },
          },
        }).success,
      ).toBe(false);
    }
  });

  it('rejects NaN, Infinity, negative numbers, and invalid percentages/rates', () => {
    const base = sampleSummaryWithSmartCube();

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: { ...base.session, meanMs: Number.NaN },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: { ...base.session, bestMs: Number.POSITIVE_INFINITY },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: { ...base.session, worstMs: -1 },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: { ...base.session, totalCount: 1.5 },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        session: {
          ...base.session,
          consistency: { ...base.session.consistency!, dnfRate: 1.5 },
        },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        smartCube: { ...base.smartCube!, pausePercentage: 101 },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        smartCube: { ...base.smartCube!, analyzedCount: 0 },
      }).success,
    ).toBe(false);

    expect(
      AnalysisSummarySchema.safeParse({
        ...base,
        version: 2,
      }).success,
    ).toBe(false);
  });
});

describe('API and diagnosis schemas', () => {
  const analysisId = '550e8400-e29b-41d4-a716-446655440000';

  it('validates CreateAnalysisRequestSchema and rejects extra fields', () => {
    const request = { summary: sampleSummaryWithoutSmartCube() };
    expect(CreateAnalysisRequestSchema.parse(request)).toEqual(request);
    expect(CreateAnalysisRequestSchema.safeParse({ ...request, note: 'please help' }).success).toBe(
      false,
    );
  });

  it('validates CreateAnalysisAcceptedSchema (HTTP 202)', () => {
    const accepted = { id: analysisId, status: 'queued' as const };
    expect(CreateAnalysisAcceptedSchema.parse(accepted)).toEqual(accepted);
    expect(
      CreateAnalysisAcceptedSchema.safeParse({ id: 'not-a-uuid', status: 'queued' }).success,
    ).toBe(false);
    expect(
      CreateAnalysisAcceptedSchema.safeParse({ id: analysisId, status: 'completed' }).success,
    ).toBe(false);
    expect(CreateAnalysisAcceptedSchema.safeParse({ ...accepted, extra: true }).success).toBe(
      false,
    );
  });

  it('validates AnalysisDiagnosisSchema and rejects unknown cases or extra fields', () => {
    const diagnosis = sampleDiagnosis();
    expect(AnalysisDiagnosisSchema.parse(diagnosis)).toEqual(diagnosis);
    expect(AnalysisDiagnosisSchema.safeParse({ ...diagnosis, rawPrompt: 'leak' }).success).toBe(
      false,
    );
    expect(
      AnalysisDiagnosisSchema.safeParse({
        ...diagnosis,
        bottlenecks: [{ ...diagnosis.bottlenecks[0]!, cases: ['PLL Fake'] }],
      }).success,
    ).toBe(false);
    expect(
      AnalysisDiagnosisSchema.safeParse({
        ...diagnosis,
        recommendations: [{ ...diagnosis.recommendations[0]!, drillKind: 'invalid' }],
      }).success,
    ).toBe(false);
    expect(
      AnalysisDiagnosisSchema.safeParse({
        ...diagnosis,
        headline: '   ',
      }).success,
    ).toBe(false);
  });

  it('validates all discriminated variants of AnalysisResponseSchema', () => {
    const queued = {
      id: analysisId,
      status: 'queued' as const,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
    };
    const processing = {
      id: analysisId,
      status: 'processing' as const,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_001_000,
    };
    const completed = {
      id: analysisId,
      status: 'completed' as const,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_005_000,
      completedAt: 1_700_000_005_000,
      diagnosis: sampleDiagnosis(),
    };
    const failed = {
      id: analysisId,
      status: 'failed' as const,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_003_000,
      errorCode: 'provider_error' as const,
    };

    expect(AnalysisResponseSchema.parse(queued)).toEqual(queued);
    expect(AnalysisResponseSchema.parse(processing)).toEqual(processing);
    expect(AnalysisResponseSchema.parse(completed)).toEqual(completed);
    expect(AnalysisResponseSchema.parse(failed)).toEqual(failed);

    expect(
      AnalysisResponseSchema.safeParse({ ...queued, diagnosis: sampleDiagnosis() }).success,
    ).toBe(false);
    expect(AnalysisResponseSchema.safeParse({ ...failed, message: 'SQLITE_BUSY' }).success).toBe(
      false,
    );
    expect(
      AnalysisResponseSchema.safeParse({ ...failed, errorCode: 'raw_database_error' }).success,
    ).toBe(false);
  });

  it('validates ApiErrorSchema and AnalysisErrorCodeSchema', () => {
    for (const code of ANALYSIS_ERROR_CODES) {
      expect(AnalysisErrorCodeSchema.parse(code)).toBe(code);
      expect(ApiErrorSchema.parse({ errorCode: code })).toEqual({ errorCode: code });
    }
    expect(ApiErrorSchema.parse({ errorCode: 'rate_limited', retryAfterSeconds: 60 })).toEqual({
      errorCode: 'rate_limited',
      retryAfterSeconds: 60,
    });
    expect(
      ApiErrorSchema.safeParse({ errorCode: 'internal_error', message: 'stack trace' }).success,
    ).toBe(false);
    expect(ApiErrorSchema.safeParse({ errorCode: 'unknown_code' }).success).toBe(false);
  });
});
