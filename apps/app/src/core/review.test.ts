import { describe, expect, it } from 'vitest';

import {
  REVIEW_FROM_MS,
  REVIEW_FROM_SOLVES,
  reviewPage,
  shouldAskReview,
  type ReviewMoment,
} from './review';

const now = Date.parse('2026-12-19T12:00:00Z');

const moment = (changes: Partial<ReviewMoment> = {}): ReviewMoment => ({
  askedAt: null,
  solveCount: REVIEW_FROM_SOLVES,
  oldestSolveAt: now - REVIEW_FROM_MS,
  now,
  timerInFront: true,
  solving: false,
  zen: false,
  layerOpen: false,
  updateRequired: false,
  ...changes,
});

describe('shouldAskReview', () => {
  it('asks after a best in a session used for a while', () => {
    expect(shouldAskReview(moment())).toBe(true);
  });

  it('never asks twice, however long ago the first time was', () => {
    expect(shouldAskReview(moment({ askedAt: now - 1 }))).toBe(false);
    expect(shouldAskReview(moment({ askedAt: 0, solveCount: 100_000 }))).toBe(false);
  });

  it('waits for enough solves', () => {
    expect(shouldAskReview(moment({ solveCount: REVIEW_FROM_SOLVES - 1 }))).toBe(false);
  });

  it('waits for the session to be a few days old', () => {
    expect(shouldAskReview(moment({ oldestSolveAt: now - REVIEW_FROM_MS + 1 }))).toBe(false);
    expect(shouldAskReview(moment({ oldestSolveAt: null }))).toBe(false);
  });

  it('does not take a clock set back for an old session', () => {
    expect(shouldAskReview(moment({ oldestSolveAt: now + REVIEW_FROM_MS }))).toBe(false);
  });

  it('waits for the timer to be the screen in front', () => {
    expect(shouldAskReview(moment({ timerInFront: false }))).toBe(false);
  });

  it('never comes over a solve, zen mode, a sheet or the update screen', () => {
    expect(shouldAskReview(moment({ solving: true }))).toBe(false);
    expect(shouldAskReview(moment({ zen: true }))).toBe(false);
    expect(shouldAskReview(moment({ layerOpen: true }))).toBe(false);
    expect(shouldAskReview(moment({ updateRequired: true }))).toBe(false);
  });
});

describe('reviewPage', () => {
  it('opens the App Store where a review is written', () => {
    expect(reviewPage('appStore', 'https://apps.apple.com/app/id1', 'app.example')).toBe(
      'https://apps.apple.com/app/id1?action=write-review',
    );
  });

  it('opens Google Play on the app, at its reviews', () => {
    expect(
      reviewPage('googlePlay', 'https://play.google.com/store/apps/details?id=x', 'app.example'),
    ).toBe('market://details?id=app.example&showAllReviews=true');
  });

  it('has no page while the app is not in the store', () => {
    expect(reviewPage('appStore', null, 'app.example')).toBeNull();
    expect(reviewPage('googlePlay', null, 'app.example')).toBeNull();
    expect(reviewPage('googlePlay', 'https://play.google.com/x', null)).toBeNull();
  });
});
