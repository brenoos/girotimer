import { z } from 'zod';

/** WCA puzzle ids in official order, matching `apps/app/src/core/scramble`. */
export const PUZZLE_IDS = [
  '333',
  '222',
  '444',
  '555',
  '666',
  '777',
  'pyram',
  'skewb',
  'minx',
  'sq1',
  'clock',
] as const;

export const PuzzleIdSchema = z.enum(PUZZLE_IDS);
export type PuzzleId = z.infer<typeof PuzzleIdSchema>;

/** Supported analysis languages, matching `apps/app/src/core/language`. */
export const ANALYSIS_LANGUAGES = ['en-US', 'pt-BR'] as const;

export const AnalysisLanguageSchema = z.enum(ANALYSIS_LANGUAGES);
export type AnalysisLanguage = z.infer<typeof AnalysisLanguageSchema>;

/** Solve penalties, matching `apps/app/src/core/format/time`. */
export const PENALTIES = ['none', 'plus2', 'dnf'] as const;

export const PenaltySchema = z.enum(PENALTIES);
export type Penalty = z.infer<typeof PenaltySchema>;

/** CFOP stages, matching `apps/app/src/core/cube/types`. */
export const STAGES = ['cross', 'f2l', 'oll', 'pll'] as const;

export const StageSchema = z.enum(STAGES);
export type Stage = z.infer<typeof StageSchema>;

/** CFOP steps in order, matching `apps/app/src/core/cube/types`. */
export const STEP_IDS = ['cross', 'pair1', 'pair2', 'pair3', 'pair4', 'oll', 'pll'] as const;

export const StepIdSchema = z.enum(STEP_IDS);
export type StepId = z.infer<typeof StepIdSchema>;

/** Drill kinds, matching `apps/app/src/core/drills/types`. */
export const DRILL_KINDS = ['cross', 'f2l', 'f2lFull', 'oll', 'pll'] as const;

export const DrillKindSchema = z.enum(DRILL_KINDS);
export type DrillKind = z.infer<typeof DrillKindSchema>;

/** Standard F2L case names (1–41), matching `apps/app/src/core/cube/cases`. */
export const F2L_CASE_NAMES = [
  'F2L 1',
  'F2L 2',
  'F2L 3',
  'F2L 4',
  'F2L 5',
  'F2L 6',
  'F2L 7',
  'F2L 8',
  'F2L 9',
  'F2L 10',
  'F2L 11',
  'F2L 12',
  'F2L 13',
  'F2L 14',
  'F2L 15',
  'F2L 16',
  'F2L 17',
  'F2L 18',
  'F2L 19',
  'F2L 20',
  'F2L 21',
  'F2L 22',
  'F2L 23',
  'F2L 24',
  'F2L 25',
  'F2L 26',
  'F2L 27',
  'F2L 28',
  'F2L 29',
  'F2L 30',
  'F2L 31',
  'F2L 32',
  'F2L 33',
  'F2L 34',
  'F2L 35',
  'F2L 36',
  'F2L 37',
  'F2L 38',
  'F2L 39',
  'F2L 40',
  'F2L 41',
] as const;

export const F2lCaseNameSchema = z.enum(F2L_CASE_NAMES);
export type F2lCaseName = z.infer<typeof F2lCaseNameSchema>;

/** Standard OLL case names (1–57), matching `apps/app/src/core/cube/cases`. */
export const OLL_CASE_NAMES = [
  'OLL 1',
  'OLL 2',
  'OLL 3',
  'OLL 4',
  'OLL 5',
  'OLL 6',
  'OLL 7',
  'OLL 8',
  'OLL 9',
  'OLL 10',
  'OLL 11',
  'OLL 12',
  'OLL 13',
  'OLL 14',
  'OLL 15',
  'OLL 16',
  'OLL 17',
  'OLL 18',
  'OLL 19',
  'OLL 20',
  'OLL 21',
  'OLL 22',
  'OLL 23',
  'OLL 24',
  'OLL 25',
  'OLL 26',
  'OLL 27',
  'OLL 28',
  'OLL 29',
  'OLL 30',
  'OLL 31',
  'OLL 32',
  'OLL 33',
  'OLL 34',
  'OLL 35',
  'OLL 36',
  'OLL 37',
  'OLL 38',
  'OLL 39',
  'OLL 40',
  'OLL 41',
  'OLL 42',
  'OLL 43',
  'OLL 44',
  'OLL 45',
  'OLL 46',
  'OLL 47',
  'OLL 48',
  'OLL 49',
  'OLL 50',
  'OLL 51',
  'OLL 52',
  'OLL 53',
  'OLL 54',
  'OLL 55',
  'OLL 56',
  'OLL 57',
] as const;

export const OllCaseNameSchema = z.enum(OLL_CASE_NAMES);
export type OllCaseName = z.infer<typeof OllCaseNameSchema>;

/** Standard PLL case names (21), matching `apps/app/src/core/cube/cases`. */
export const PLL_CASE_NAMES = [
  'PLL Aa',
  'PLL Ab',
  'PLL E',
  'PLL F',
  'PLL Ga',
  'PLL Gb',
  'PLL Gc',
  'PLL Gd',
  'PLL H',
  'PLL Ja',
  'PLL Jb',
  'PLL Na',
  'PLL Nb',
  'PLL Ra',
  'PLL Rb',
  'PLL T',
  'PLL Ua',
  'PLL Ub',
  'PLL V',
  'PLL Y',
  'PLL Z',
] as const;

export const PllCaseNameSchema = z.enum(PLL_CASE_NAMES);
export type PllCaseName = z.infer<typeof PllCaseNameSchema>;

/** All 119 recognized CFOP cases (41 F2L + 57 OLL + 21 PLL). */
export const CASE_NAMES = [...F2L_CASE_NAMES, ...OLL_CASE_NAMES, ...PLL_CASE_NAMES] as const;

export const CaseNameSchema = z.enum(CASE_NAMES);
export type CaseName = z.infer<typeof CaseNameSchema>;
