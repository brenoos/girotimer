import type { Face } from '../cube/state';

/** The card's own units: the image is a multiple of them. */
export const CARD_WIDTH = 480;
export const CARD_HEIGHT = 600;
export const MARGIN = 48;
export const INNER = CARD_WIDTH - 2 * MARGIN;

export type CardColors = {
  paper: string;
  ink: string;
  graphite: string;
  quiet: string;
  hands: string;
  /** The trend line and its best: blue, whatever the session's color. */
  trendLine: string;
  /** A best: its time, and its stages' marks. */
  goodText: string;
  goodLine: string;
  body: string;
  puzzleFill: (color: string) => string;
  /** A sticker of the cube in volume, by the face it belongs to; null when it doesn't matter. */
  faceFill: (face: Face | null) => string;
};

export type Weight = 'medium' | 'semibold' | 'bold';

export type CardShape =
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      radius: number;
      fill: string;
    }
  | {
      kind: 'path';
      d: string;
      fill: string | null;
      stroke: string | null;
      strokeWidth: number;
      /** Moves and scales the path: x, y, scale. */
      place: [number, number, number];
    }
  | {
      kind: 'text';
      text: string;
      x: number;
      /** The baseline. */
      y: number;
      size: number;
      weight: Weight;
      letterSpacing: number;
      fill: string;
      anchor: 'start' | 'end';
    };
