import { describe, expect, it } from 'vitest';

import enUS from '../i18n/en-US.json';
import ptBR from '../i18n/pt-BR.json';
import { space, type as typeTokens } from '../ui/tokens';

import { DOCK_TOKENS, fitDock } from './dockFit';
import { advanceOf } from './share/testFont';

function measuredLabelWidth(label: string): number {
  return advanceOf(label, 'semibold') * typeTokens.bodyStrong.fontSize;
}

const englishTabLabels = [
  enUS.tabs.timer,
  enUS.tabs.times,
  enUS.tabs.stats,
  enUS.tabs.train,
] as const;

const portugueseTabLabels = [
  ptBR.tabs.timer,
  ptBR.tabs.times,
  ptBR.tabs.stats,
  ptBR.tabs.train,
] as const;

describe('fitDock', () => {
  it('stays aligned with the spacing tokens in src/ui/tokens.ts', () => {
    expect(DOCK_TOKENS.viewportMargin).toBe(space.md);
    expect(DOCK_TOKENS.labelGap).toBe(space.sm);
    expect(DOCK_TOKENS.spaceExtraSmall).toBe(space.xs);
    expect(DOCK_TOKENS.spaceSmall).toBe(space.sm);
    expect(DOCK_TOKENS.spaceMedium).toBe(space.md);
    expect(DOCK_TOKENS.spaceLarge).toBe(space.lg);
  });

  it('keeps stage 0 untouched whenever the natural dock fits within viewport minus 2 x space.md', () => {
    for (const viewportWidth of [360, 390, 430, 768, 1280]) {
      for (const label of [...englishTabLabels, ...portugueseTabLabels]) {
        const result = fitDock({
          viewportWidth,
          activeLabelWidth: measuredLabelWidth(label),
        });
        expect(result.stage, `${viewportWidth} ${label}`).toBe(0);
        expect(result.showLabel).toBe(true);
        expect(result.dockGap).toBe(space.xs);
        expect(result.dockPaddingHorizontal).toBe(space.xs);
        expect(result.activeItemPaddingHorizontal).toBe(space.lg);
        expect(result.inactiveItemPaddingHorizontal).toBe(space.md);
        expect(result.itemMinimumWidth).toBe(48);
        expect(result.dockWidth).toBe(result.naturalWidth);
        expect(result.dockWidth).toBeLessThanOrEqual(viewportWidth - 2 * space.md);
      }
    }
  });

  it('drops only the longest label (pt-BR Stats) in stage 1 at 320 px', () => {
    for (const label of [...englishTabLabels, ...portugueseTabLabels]) {
      const result = fitDock({
        viewportWidth: 320,
        activeLabelWidth: measuredLabelWidth(label),
      });
      expect(result.dockWidth, `320 ${label}`).toBeLessThanOrEqual(320 - 2 * space.md);
      if (label !== ptBR.tabs.stats) {
        expect(result.stage, `320 ${label}`).toBe(0);
        expect(result.showLabel).toBe(true);
        continue;
      }
      expect(result.naturalWidth).toBeGreaterThan(320 - 2 * space.md);
      expect(result.stage, `320 ${label}`).toBe(1);
      expect(result.showLabel).toBe(false);
      expect(result.dockWidth).toBe(220);
      expect(result.dockGap).toBe(space.xs);
      expect(result.dockPaddingHorizontal).toBe(space.xs);
      expect(result.activeItemPaddingHorizontal).toBe(space.lg);
      expect(result.inactiveItemPaddingHorizontal).toBe(space.md);
      expect(result.activeItemWidth).toBe(54);
      expect(result.inactiveItemWidth).toBe(48);
    }
  });

  it('counts four tabs unless told otherwise', () => {
    const input = { viewportWidth: 320, activeLabelWidth: measuredLabelWidth(ptBR.tabs.timer) };
    expect(fitDock(input)).toEqual(fitDock({ ...input, tabCount: 4 }));
    // One more tab takes its 48 px and a gap, and here the label with them.
    const five = fitDock({ ...input, tabCount: 5 });
    expect(five.naturalWidth).toBe(fitDock(input).naturalWidth + 48 + space.xs);
    expect(five.stage).toBe(1);
    expect(five.dockWidth).toBe(272);
  });

  it('handles exact boundary limits between stage 0, stage 1 and stage 2', () => {
    // At 320 px, maximumDockWidth is 296 px. Natural width is 228 + activeLabelWidth.
    const exactStageZero = fitDock({ viewportWidth: 320, activeLabelWidth: 68 });
    expect(exactStageZero.maximumDockWidth).toBe(296);
    expect(exactStageZero.naturalWidth).toBe(296);
    expect(exactStageZero.stage).toBe(0);
    expect(exactStageZero.showLabel).toBe(true);

    const justOverStageZero = fitDock({ viewportWidth: 320, activeLabelWidth: 68.01 });
    expect(justOverStageZero.stage).toBe(1);
    expect(justOverStageZero.showLabel).toBe(false);

    // Stage 1 width is 220 px, which matches maximumDockWidth at viewportWidth = 244 px.
    const exactStageOne = fitDock({ viewportWidth: 244, activeLabelWidth: 70 });
    expect(exactStageOne.maximumDockWidth).toBe(220);
    expect(exactStageOne.stage).toBe(1);
    expect(exactStageOne.dockWidth).toBe(220);

    const justOverStageOne = fitDock({ viewportWidth: 243.9, activeLabelWidth: 70 });
    expect(justOverStageOne.stage).toBe(2);
    expect(justOverStageOne.dockWidth).toBe(214);
  });

  it('reduces gap and horizontal pill padding in token steps in stage 2 down to the 44 px floor', () => {
    const stepOne = fitDock({ viewportWidth: 238, activeLabelWidth: 70 });
    expect(stepOne.stage).toBe(2);
    expect(stepOne.dockWidth).toBe(214);
    expect(stepOne.dockGap).toBe(space.xs);
    expect(stepOne.dockPaddingHorizontal).toBe(space.xs);
    expect(stepOne.activeItemPaddingHorizontal).toBe(space.md);
    expect(stepOne.inactiveItemPaddingHorizontal).toBe(space.md);

    const stepTwo = fitDock({ viewportWidth: 226, activeLabelWidth: 70 });
    expect(stepTwo.stage).toBe(2);
    expect(stepTwo.dockWidth).toBe(202);
    expect(stepTwo.dockGap).toBe(0);
    expect(stepTwo.dockPaddingHorizontal).toBe(space.xs);

    const stepThree = fitDock({ viewportWidth: 218, activeLabelWidth: 70 });
    expect(stepThree.stage).toBe(2);
    expect(stepThree.dockWidth).toBe(194);
    expect(stepThree.dockGap).toBe(0);
    expect(stepThree.dockPaddingHorizontal).toBe(0);

    const stepFour = fitDock({ viewportWidth: 210, activeLabelWidth: 70 });
    expect(stepFour.stage).toBe(2);
    expect(stepFour.dockWidth).toBe(186);
    expect(stepFour.activeItemWidth).toBe(46);
    expect(stepFour.inactiveItemWidth).toBe(46);

    const floorStep = fitDock({ viewportWidth: 202, activeLabelWidth: 70 });
    expect(floorStep.stage).toBe(2);
    expect(floorStep.dockWidth).toBe(178);
    expect(floorStep.dockGap).toBe(0);
    expect(floorStep.dockPaddingHorizontal).toBe(0);
    expect(floorStep.activeItemPaddingHorizontal).toBe(space.sm);
    expect(floorStep.inactiveItemPaddingHorizontal).toBe(space.sm);
    expect(floorStep.itemMinimumWidth).toBe(44);
    expect(floorStep.activeItemWidth).toBe(44);
    expect(floorStep.inactiveItemWidth).toBe(44);
  });

  it('never shrinks any touch target below 44 px (4 x 44 = 176 px floor)', () => {
    for (let viewportWidth = 0; viewportWidth <= 500; viewportWidth += 10) {
      const result = fitDock({
        viewportWidth,
        activeLabelWidth: measuredLabelWidth(ptBR.tabs.stats),
      });
      expect(result.activeItemWidth, `active at ${viewportWidth}`).toBeGreaterThanOrEqual(44);
      expect(result.inactiveItemWidth, `inactive at ${viewportWidth}`).toBeGreaterThanOrEqual(44);
      expect(3 * result.inactiveItemWidth + result.activeItemWidth).toBeGreaterThanOrEqual(176);
    }
  });
});
