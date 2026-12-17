/**
 * Decides how the bottom dock fits a viewport by measurement, never by a fixed
 * screen breakpoint. Pure TypeScript, so the rule is tested apart from React Native.
 */

export const DOCK_TOKENS = {
  /** Outer margin kept on each side of the dock (`space.md`). */
  viewportMargin: 12,
  /** Border around the dock pill (`borderWidth: 1`). */
  borderWidth: 1,
  /** Icon size inside every tab (`size={22}`). Never shrinks. */
  iconSize: 22,
  /** Gap between the active tab's icon and its label (`space.sm`). */
  labelGap: 8,
  /** Minimum width and height of every tab touch target (44 px). */
  minimumTouchTarget: 44,
  /** Default minimum width of each tab when there is room (48 px). */
  comfortableItemMinimumWidth: 48,
  /** Space token steps from `src/ui/tokens.ts`. */
  spaceExtraSmall: 4,
  spaceSmall: 8,
  spaceMedium: 12,
  spaceLarge: 16,
} as const;

export type DockFitStage = 0 | 1 | 2;

export type DockFitInput = {
  viewportWidth: number;
  activeLabelWidth: number;
  tabCount?: number;
};

export type DockFit = {
  stage: DockFitStage;
  showLabel: boolean;
  maximumDockWidth: number;
  naturalWidth: number;
  dockWidth: number;
  dockGap: number;
  dockPaddingHorizontal: number;
  activeItemPaddingHorizontal: number;
  inactiveItemPaddingHorizontal: number;
  itemMinimumWidth: number;
  activeItemWidth: number;
  inactiveItemWidth: number;
};

type DockLayoutStep = {
  dockGap: number;
  dockPaddingHorizontal: number;
  activeItemPaddingHorizontal: number;
  inactiveItemPaddingHorizontal: number;
  itemMinimumWidth: number;
};

const DEFAULT_LAYOUT_STEP: DockLayoutStep = {
  dockGap: DOCK_TOKENS.spaceExtraSmall,
  dockPaddingHorizontal: DOCK_TOKENS.spaceExtraSmall,
  activeItemPaddingHorizontal: DOCK_TOKENS.spaceLarge,
  inactiveItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
  itemMinimumWidth: DOCK_TOKENS.comfortableItemMinimumWidth,
};

/**
 * Ordered token steps for Stage 2 when even the icon-only dock exceeds the
 * available room. Stops at a floor where every touch target stays at least 44 px.
 */
const STAGE_TWO_STEPS: readonly DockLayoutStep[] = [
  {
    dockGap: DOCK_TOKENS.spaceExtraSmall,
    dockPaddingHorizontal: DOCK_TOKENS.spaceExtraSmall,
    activeItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    inactiveItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    itemMinimumWidth: DOCK_TOKENS.comfortableItemMinimumWidth,
  },
  {
    dockGap: 0,
    dockPaddingHorizontal: DOCK_TOKENS.spaceExtraSmall,
    activeItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    inactiveItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    itemMinimumWidth: DOCK_TOKENS.comfortableItemMinimumWidth,
  },
  {
    dockGap: 0,
    dockPaddingHorizontal: 0,
    activeItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    inactiveItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    itemMinimumWidth: DOCK_TOKENS.comfortableItemMinimumWidth,
  },
  {
    dockGap: 0,
    dockPaddingHorizontal: 0,
    activeItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    inactiveItemPaddingHorizontal: DOCK_TOKENS.spaceMedium,
    itemMinimumWidth: DOCK_TOKENS.minimumTouchTarget,
  },
  {
    dockGap: 0,
    dockPaddingHorizontal: 0,
    activeItemPaddingHorizontal: DOCK_TOKENS.spaceSmall,
    inactiveItemPaddingHorizontal: DOCK_TOKENS.spaceSmall,
    itemMinimumWidth: DOCK_TOKENS.minimumTouchTarget,
  },
];

function measureCandidate(
  step: DockLayoutStep,
  showLabel: boolean,
  activeLabelWidth: number,
  tabCount: number,
): Omit<DockFit, 'stage' | 'maximumDockWidth' | 'naturalWidth'> {
  const safeTabCount = Math.max(0, Math.floor(tabCount));
  const inactiveCount = Math.max(0, safeTabCount - 1);
  const gapCount = Math.max(0, safeTabCount - 1);
  const enforcedMinimumWidth = Math.max(DOCK_TOKENS.minimumTouchTarget, step.itemMinimumWidth);
  const inactiveItemWidth = Math.max(
    enforcedMinimumWidth,
    DOCK_TOKENS.iconSize + 2 * step.inactiveItemPaddingHorizontal,
  );
  const activeContentWidth = showLabel
    ? DOCK_TOKENS.iconSize +
      DOCK_TOKENS.labelGap +
      Math.max(0, activeLabelWidth) +
      2 * step.activeItemPaddingHorizontal
    : DOCK_TOKENS.iconSize + 2 * step.activeItemPaddingHorizontal;
  const activeItemWidth = Math.max(enforcedMinimumWidth, activeContentWidth);
  const dockWidth =
    2 * DOCK_TOKENS.borderWidth +
    2 * step.dockPaddingHorizontal +
    gapCount * step.dockGap +
    inactiveCount * inactiveItemWidth +
    (safeTabCount > 0 ? activeItemWidth : 0);

  return {
    showLabel,
    dockWidth,
    dockGap: step.dockGap,
    dockPaddingHorizontal: step.dockPaddingHorizontal,
    activeItemPaddingHorizontal: step.activeItemPaddingHorizontal,
    inactiveItemPaddingHorizontal: step.inactiveItemPaddingHorizontal,
    itemMinimumWidth: enforcedMinimumWidth,
    activeItemWidth,
    inactiveItemWidth,
  };
}

/**
 * Computes the dock stage and spacing tokens for the current viewport and
 * measured active tab label width:
 * - Stage 0: full dock with active tab label.
 * - Stage 1: active tab shows icon only inside its ink pill.
 * - Stage 2: reduces inter-tab gap and horizontal pill padding in token steps
 *   down to the 44 px minimum touch target floor.
 */
export function fitDock({ viewportWidth, activeLabelWidth, tabCount = 4 }: DockFitInput): DockFit {
  const maximumDockWidth = viewportWidth - 2 * DOCK_TOKENS.viewportMargin;
  const stageZero = measureCandidate(DEFAULT_LAYOUT_STEP, true, activeLabelWidth, tabCount);
  const naturalWidth = stageZero.dockWidth;

  if (naturalWidth <= maximumDockWidth) {
    return {
      stage: 0,
      maximumDockWidth,
      naturalWidth,
      ...stageZero,
    };
  }

  const stageOne = measureCandidate(DEFAULT_LAYOUT_STEP, false, activeLabelWidth, tabCount);
  if (stageOne.dockWidth <= maximumDockWidth) {
    return {
      stage: 1,
      maximumDockWidth,
      naturalWidth,
      ...stageOne,
    };
  }

  let selectedStageTwo = measureCandidate(
    STAGE_TWO_STEPS[STAGE_TWO_STEPS.length - 1]!,
    false,
    activeLabelWidth,
    tabCount,
  );
  for (const step of STAGE_TWO_STEPS) {
    const candidate = measureCandidate(step, false, activeLabelWidth, tabCount);
    if (candidate.dockWidth <= maximumDockWidth) {
      selectedStageTwo = candidate;
      break;
    }
  }

  return {
    stage: 2,
    maximumDockWidth,
    naturalWidth,
    ...selectedStageTwo,
  };
}
