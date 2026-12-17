import { describe, expect, it } from 'vitest';

import { space, type } from '@/ui/tokens';

import {
  fittedMinimumWidth,
  fittedNativeNumberLayout,
  fittedNumberSize,
  numberForHeight,
  numberWidthInEms,
  READY_SCALE,
} from './numberSize';

describe('numberWidthInEms', () => {
  it('counts digits, colons and dots', () => {
    expect(numberWidthInEms('12.34')).toBeCloseTo(4 * 0.62 + 0.2865, 10);
    expect(numberWidthInEms('1:23.45')).toBeCloseTo(5 * 0.62 + 0.328 + 0.2865, 10);
    expect(numberWidthInEms('1:02:03.45')).toBeCloseTo(7 * 0.62 + 2 * 0.328 + 0.2865, 10);
  });

  it('adds the letter spacing after every character', () => {
    expect(numberWidthInEms('12.34', -0.03)).toBeCloseTo(4 * 0.62 + 0.2865 - 5 * 0.03, 10);
  });

  it("takes the letter spacing of the timer's type", () => {
    const { fontSize, letterSpacing } = type.timerDeskLarge;
    const spacing = letterSpacing / fontSize;
    expect(numberWidthInEms('0', spacing)).toBeCloseTo(0.5855, 4);
    expect(numberWidthInEms(':', spacing)).toBeCloseTo(0.2935, 4);
    expect(numberWidthInEms('.', spacing)).toBeCloseTo(0.2521, 3);
  });

  it('counts letters and signs as digits', () => {
    expect(numberWidthInEms('DNF')).toBeCloseTo(3 * 0.62, 10);
    expect(numberWidthInEms('12.34+')).toBeCloseTo(5 * 0.62 + 0.2865, 10);
  });

  it('is nothing for an empty text', () => {
    expect(numberWidthInEms('')).toBe(0);
  });
});

describe('fittedNumberSize', () => {
  it('keeps the layout size when the number fits', () => {
    expect(fittedNumberSize('12.34', 184, 900, -6)).toBe(184);
    expect(fittedNumberSize('DNF', 232, 856, -8)).toBe(232);
  });

  it('never grows past the layout size', () => {
    expect(fittedNumberSize('1', 96, 10_000, -3)).toBe(96);
  });

  it('shrinks on a narrow stage, to exactly the room', () => {
    const spacing = -6 / 184;
    const size = fittedNumberSize('1:23.45', 184, 500, -6);
    expect(size).toBeCloseTo(500 / numberWidthInEms('1:23.45', spacing), 10);
    expect(size * numberWidthInEms('1:23.45', spacing)).toBeCloseTo(500, 10);
  });

  it('shrinks when the text gains a character', () => {
    const before = fittedNumberSize('59.99', 184, 600, -6);
    const after = fittedNumberSize('1:00.00', 184, 600, -6);
    expect(before).toBe(184);
    expect(after).toBeLessThan(before);
  });

  it('keeps the layout size before the room is measured', () => {
    expect(fittedNumberSize('1:02:03.45', 184, 0, -6)).toBe(184);
  });

  it('keeps the layout size for an empty text', () => {
    expect(fittedNumberSize('', 184, 300, -6)).toBe(184);
  });
});

/**
 * The full size in the windows checked by hand: the room is the window less
 * the columns beside the stage (desk: ledger 384, shelf 256 from 1280) and
 * the timer's padding on both sides (phone `space.xl`, desk `space.xxl`), and
 * the type is the one `TimerView` picks for that width.
 */
describe('fittedNumberSize in real windows', () => {
  const phoneRoom = (window: number) => window - 2 * space.xl;
  const deskRoom = (window: number) => window - 384 - (window >= 1280 ? 256 : 0) - 2 * space.xxl;
  const fitted = (
    text: string,
    layout: { fontSize: number; letterSpacing: number },
    room: number,
  ) => fittedNumberSize(text, layout.fontSize, room, layout.letterSpacing);

  it.each([
    { text: '12.60', window: 930, layout: type.timerDesk, room: deskRoom(930), size: 184 },
    { text: '1:23.60', window: 1600, layout: type.timerDeskLarge, room: deskRoom(1600), size: 232 },
    { text: '1:23.60', window: 390, layout: type.timer, room: phoneRoom(390), size: 96 },
    { text: '123.60', window: 360, layout: type.timer, room: phoneRoom(360), size: 96 },
    { text: '1:02:03.60', window: 768, layout: type.timerLarge, room: phoneRoom(768), size: 132 },
    { text: '1:02:03.60', window: 899, layout: type.timerLarge, room: phoneRoom(899), size: 132 },
  ])('$text at $window px is $size', ({ text, layout, room, size }) => {
    expect(fitted(text, layout, room)).toBe(size);
  });

  it('still never overflows its room', () => {
    for (const window of [320, 360, 390, 768, 899, 930, 1280, 1600]) {
      const layout = window >= 900 ? type.timerDesk : type.timer;
      const room = window >= 900 ? deskRoom(window) : phoneRoom(window);
      for (const text of ['1:02:03.60', '12:34:56.78', 'DNF']) {
        const size = fitted(text, layout, room);
        expect(
          size * numberWidthInEms(text, layout.letterSpacing / layout.fontSize),
        ).toBeLessThanOrEqual(room + 1e-9);
      }
    }
  });
});

describe('fittedMinimumWidth', () => {
  it('caps the minimum width at the measured room', () => {
    expect(fittedMinimumWidth(280, 272)).toBe(272);
    expect(fittedMinimumWidth(280, 327)).toBe(280);
  });

  it('keeps the layout minimum width before the room is measured', () => {
    expect(fittedMinimumWidth(280, 0)).toBe(280);
  });
});

describe('GT-5 native phone acceptance widths', () => {
  const acceptanceTexts = [
    '12.60',
    '12.607',
    '1:23.60',
    '1:23.609',
    '10:00.60',
    '10:00.600',
    '1:02:03.60',
    '1:02:03.604',
  ] as const;
  const phoneRoom = (windowWidth: number) => windowWidth - 2 * space.xl;
  const spacingShare = type.timer.letterSpacing / type.timer.fontSize;

  it('fits all 8 QA texts on iPhone SE (375 pt) and Android 320 dp without exceeding the token', () => {
    const narrowRooms = [phoneRoom(375), phoneRoom(320)] as const;
    for (const room of narrowRooms) {
      for (const text of [...acceptanceTexts, 'DNF', '1:02:05.45+']) {
        const size = fittedNumberSize(text, type.timer.fontSize, room, type.timer.letterSpacing);
        expect(size).toBeLessThanOrEqual(type.timer.fontSize);
        expect(size * numberWidthInEms(text, spacingShare)).toBeLessThanOrEqual(room + 1e-9);
      }
    }

    expect(
      fittedNumberSize(
        '1:02:03.604',
        type.timer.fontSize,
        phoneRoom(375),
        type.timer.letterSpacing,
      ),
    ).toBeCloseTo(58.83, 2);
    expect(
      fittedNumberSize(
        '1:02:03.604',
        type.timer.fontSize,
        phoneRoom(320),
        type.timer.letterSpacing,
      ),
    ).toBeCloseTo(48.93, 2);
    expect(
      fittedNumberSize('12.607', type.timer.fontSize, phoneRoom(375), type.timer.letterSpacing),
    ).toBe(96);
    expect(
      fittedNumberSize('12.607', type.timer.fontSize, phoneRoom(320), type.timer.letterSpacing),
    ).toBeCloseTo(85.03, 2);
  });

  it('never overflows the room at 1.02 ready scale across native pixel ratios', () => {
    const texts = [...acceptanceTexts, 'DNF', '1:02:05.45+', '12:34:56.789+'] as const;
    const windowWidths = [320, 360, 375, 390, 412, 768] as const;
    const pixelRatios = [1, 1.5, 2, 2.625, 2.75, 3, 4] as const;

    for (const windowWidth of windowWidths) {
      const token = windowWidth >= 768 ? type.timerLarge : type.timer;
      const room = phoneRoom(windowWidth);
      const tokenSpacingShare = token.letterSpacing / token.fontSize;

      for (const pixelRatio of pixelRatios) {
        for (const text of texts) {
          const result = fittedNativeNumberLayout(
            text,
            token.fontSize,
            room,
            token.letterSpacing,
            280,
            READY_SCALE,
            pixelRatio,
          );
          const ems = numberWidthInEms(text, tokenSpacingShare);

          expect(result.fontSize).toBeLessThanOrEqual(token.fontSize);
          expect(result.fontSize * ems * READY_SCALE).toBeLessThanOrEqual(room + 1e-9);
          expect(result.minWidth * READY_SCALE).toBeLessThanOrEqual(room + 1e-9);

          const androidFontPixels = Math.ceil(
            Math.fround(Math.fround(result.fontSize) * Math.fround(pixelRatio)),
          );
          const androidSpacingPixels = Math.fround(
            Math.fround(result.letterSpacing) * Math.fround(pixelRatio),
          );
          const androidTextPixels = Math.ceil(
            androidFontPixels * numberWidthInEms(text, 0) + text.length * androidSpacingPixels,
          );
          expect(androidTextPixels * READY_SCALE).toBeLessThanOrEqual(room * pixelRatio + 1e-6);

          const iosTextPoints =
            Math.ceil((result.fontSize * ems + 0.001) * pixelRatio) / pixelRatio;
          expect(iosTextPoints * READY_SCALE).toBeLessThanOrEqual(room + 1e-6);
          expect(iosTextPoints).toBeLessThanOrEqual(result.minWidth + 1e-6);
        }
      }
    }
  });

  it('keeps 12.607 at full 96 pt on iPhone SE even with ready scale reserved', () => {
    const result = fittedNativeNumberLayout(
      '12.607',
      type.timer.fontSize,
      phoneRoom(375),
      type.timer.letterSpacing,
      280,
      READY_SCALE,
      2,
    );
    expect(result.fontSize).toBe(96);
    expect(result.letterSpacing).toBe(-3);
  });

  it('keeps token size and minimum width before the room is measured', () => {
    expect(
      fittedNativeNumberLayout(
        '1:02:03.604',
        type.timer.fontSize,
        0,
        type.timer.letterSpacing,
        280,
        READY_SCALE,
        2,
      ),
    ).toEqual({
      fontSize: type.timer.fontSize,
      letterSpacing: type.timer.letterSpacing,
      minWidth: 280,
    });
  });

  it('keeps identical layout between ticks of the same character length', () => {
    const singleDigitSeconds = ['0.30', '4.85', '9.99'].map((text) =>
      fittedNativeNumberLayout(
        text,
        type.timer.fontSize,
        phoneRoom(320),
        type.timer.letterSpacing,
        280,
        READY_SCALE,
        2,
      ),
    );
    expect(singleDigitSeconds[1]).toEqual(singleDigitSeconds[0]);
    expect(singleDigitSeconds[2]).toEqual(singleDigitSeconds[0]);

    const doubleDigitSeconds = ['10.00', '34.56', '59.99'].map((text) =>
      fittedNativeNumberLayout(
        text,
        type.timer.fontSize,
        phoneRoom(320),
        type.timer.letterSpacing,
        280,
        READY_SCALE,
        2,
      ),
    );
    expect(doubleDigitSeconds[1]).toEqual(doubleDigitSeconds[0]);
    expect(doubleDigitSeconds[2]).toEqual(doubleDigitSeconds[0]);
  });
});

describe('numberForHeight', () => {
  const phone = { largest: 216, smallest: 72, tight: true };
  const tablet = { largest: 340, smallest: 72, tight: false };

  it('is the largest where there is room', () => {
    expect(numberForHeight(225, phone)).toEqual({
      fontSize: 216,
      lineHeight: 225,
      letterSpacing: -7.3,
    });
    expect(numberForHeight(500, tablet).fontSize).toBe(340);
  });

  it('shrinks with the height, the line inside the room on a tablet', () => {
    const { fontSize, lineHeight } = numberForHeight(260, tablet);
    expect(fontSize).toBe(250);
    expect(lineHeight).toBeLessThanOrEqual(260);
    // On a phone only the digits (0.72 of the size) have to be inside.
    expect(numberForHeight(129, phone).fontSize).toBe(150);
    expect(150 * 0.72).toBeLessThan(129);
  });

  it('never gets too small to read', () => {
    expect(numberForHeight(10, phone).fontSize).toBe(72);
    expect(numberForHeight(-50, tablet).fontSize).toBe(72);
  });
});
