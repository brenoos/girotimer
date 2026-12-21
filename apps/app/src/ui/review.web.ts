// The stars are the stores' own dialog: the web has none, and no store page to send to.

export type ReviewSession = {
  solveCount: number;
  oldestSolveAt: number | null;
};

export function askForReviewAfterBest(session: ReviewSession): void {
  void session;
}

export function useReviewTimer(inFront: boolean): void {
  void inFront;
}

export function reviewUrl(): string | null {
  return null;
}
