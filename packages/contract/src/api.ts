import { z } from 'zod';

import { CaseNameSchema, DrillKindSchema, StageSchema, StepIdSchema } from './lists';
import { AnalysisSummarySchema } from './summary';

const AnalysisIdSchema = z.uuid();
const AnalysisTimestampSchema = z.number().int().nonnegative();
const NonEmptyText = (maximumLength: number) => z.string().trim().min(1).max(maximumLength);

/** Closed list of domain and API error codes; raw technical errors are never returned. */
export const ANALYSIS_ERROR_CODES = [
  'unauthorized',
  'forbidden',
  'not_found',
  'invalid_request',
  'insufficient_solves',
  'quota_exceeded',
  'subscription_required',
  'rate_limited',
  'service_unavailable',
  'provider_error',
  'internal_error',
] as const;

export const AnalysisErrorCodeSchema = z.enum(ANALYSIS_ERROR_CODES);
export type AnalysisErrorCode = z.infer<typeof AnalysisErrorCodeSchema>;

export const BOTTLENECK_SEVERITIES = ['high', 'medium', 'low'] as const;

export const BottleneckSeveritySchema = z.enum(BOTTLENECK_SEVERITIES);
export type BottleneckSeverity = z.infer<typeof BottleneckSeveritySchema>;

export const AnalysisBottleneckSchema = z
  .object({
    severity: BottleneckSeveritySchema,
    title: NonEmptyText(120),
    explanation: NonEmptyText(500),
    stage: StageSchema.nullable(),
    step: StepIdSchema.nullable(),
    cases: z.array(CaseNameSchema).max(10),
  })
  .strict();
export type AnalysisBottleneck = z.infer<typeof AnalysisBottleneckSchema>;

export const AnalysisRecommendationSchema = z
  .object({
    title: NonEmptyText(120),
    action: NonEmptyText(500),
    drillKind: DrillKindSchema.nullable(),
    cases: z.array(CaseNameSchema).max(10),
  })
  .strict();
export type AnalysisRecommendation = z.infer<typeof AnalysisRecommendationSchema>;

/** Structured diagnosis produced by the LLM from an `AnalysisSummary`. */
export const AnalysisDiagnosisSchema = z
  .object({
    headline: NonEmptyText(160),
    overview: NonEmptyText(1200),
    strengths: z.array(NonEmptyText(240)).max(5),
    bottlenecks: z.array(AnalysisBottleneckSchema).min(1).max(5),
    recommendations: z.array(AnalysisRecommendationSchema).min(1).max(5),
    nextGoal: NonEmptyText(240).nullable(),
  })
  .strict();
export type AnalysisDiagnosis = z.infer<typeof AnalysisDiagnosisSchema>;

/** Request body for `POST /analyses`. */
export const CreateAnalysisRequestSchema = z
  .object({
    summary: AnalysisSummarySchema,
  })
  .strict();
export type CreateAnalysisRequest = z.infer<typeof CreateAnalysisRequestSchema>;

/** HTTP 202 response for `POST /analyses`. */
export const CreateAnalysisAcceptedSchema = z
  .object({
    id: AnalysisIdSchema,
    status: z.literal('queued'),
  })
  .strict();
export type CreateAnalysisAccepted = z.infer<typeof CreateAnalysisAcceptedSchema>;

export const QueuedAnalysisResponseSchema = z
  .object({
    id: AnalysisIdSchema,
    status: z.literal('queued'),
    createdAt: AnalysisTimestampSchema,
    updatedAt: AnalysisTimestampSchema,
  })
  .strict();
export type QueuedAnalysisResponse = z.infer<typeof QueuedAnalysisResponseSchema>;

export const ProcessingAnalysisResponseSchema = z
  .object({
    id: AnalysisIdSchema,
    status: z.literal('processing'),
    createdAt: AnalysisTimestampSchema,
    updatedAt: AnalysisTimestampSchema,
  })
  .strict();
export type ProcessingAnalysisResponse = z.infer<typeof ProcessingAnalysisResponseSchema>;

export const CompletedAnalysisResponseSchema = z
  .object({
    id: AnalysisIdSchema,
    status: z.literal('completed'),
    createdAt: AnalysisTimestampSchema,
    updatedAt: AnalysisTimestampSchema,
    completedAt: AnalysisTimestampSchema,
    diagnosis: AnalysisDiagnosisSchema,
  })
  .strict();
export type CompletedAnalysisResponse = z.infer<typeof CompletedAnalysisResponseSchema>;

export const FailedAnalysisResponseSchema = z
  .object({
    id: AnalysisIdSchema,
    status: z.literal('failed'),
    createdAt: AnalysisTimestampSchema,
    updatedAt: AnalysisTimestampSchema,
    errorCode: AnalysisErrorCodeSchema,
  })
  .strict();
export type FailedAnalysisResponse = z.infer<typeof FailedAnalysisResponseSchema>;

/** Response body for `GET /analyses/:id`. */
export const AnalysisResponseSchema = z.discriminatedUnion('status', [
  QueuedAnalysisResponseSchema,
  ProcessingAnalysisResponseSchema,
  CompletedAnalysisResponseSchema,
  FailedAnalysisResponseSchema,
]);
export type AnalysisResponse = z.infer<typeof AnalysisResponseSchema>;

/** Structured HTTP error response returned by the AI backend. */
export const ApiErrorSchema = z
  .object({
    errorCode: AnalysisErrorCodeSchema,
    retryAfterSeconds: z.number().int().nonnegative().optional(),
  })
  .strict();
export type ApiError = z.infer<typeof ApiErrorSchema>;
