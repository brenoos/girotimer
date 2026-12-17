import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';
import { withUnistyles } from 'react-native-unistyles';

export type IconName =
  | 'timer'
  | 'times'
  | 'stats'
  | 'train'
  | 'back'
  | 'settings'
  | 'keyboard'
  | 'check'
  | 'copy'
  | 'chevron'
  | 'trash'
  | 'search'
  | 'filter'
  | 'close'
  | 'bluetooth'
  | 'plus'
  | 'account'
  | 'choose'
  | 'warning'
  | 'more';

export type IconTone = 'ink' | 'graphite' | 'paper' | 'danger' | 'blue' | 'bluetooth' | 'partner';

type IconProperties = {
  name: IconName;
  tone?: IconTone;
  size?: number;
  /** Filled variant for the active tab. */
  active?: boolean;
};

// The theme color reaches the SVG through `color`; strokes use currentColor,
// so a theme change restyles icons without a React re-render. One wrapper per
// tone: `uniProps` would leak to the DOM on web (Unistyles forwards it).
const toneSvg = {
  ink: withUnistyles(Svg, (theme) => ({ color: theme.colors.ink })),
  graphite: withUnistyles(Svg, (theme) => ({ color: theme.colors.graphite })),
  paper: withUnistyles(Svg, (theme) => ({ color: theme.colors.paper })),
  danger: withUnistyles(Svg, (theme) => ({ color: theme.colors.danger })),
  /** Something on, as a filter: the app's blue, whatever the session's color. */
  blue: withUnistyles(Svg, (theme) => ({ color: theme.stickers.blue.text })),
  bluetooth: withUnistyles(Svg, (theme) => ({ color: theme.colors.bluetooth })),
  /** The partner store's block, in the store's purple. */
  partner: withUnistyles(Svg, (theme) => ({ color: theme.colors.partnerText })),
};
const color = 'currentColor';

/** Hand-drawn 24pt line icons, one stroke weight across the app. */
export function Icon({ name, tone = 'ink', size = 24, active = false }: IconProperties) {
  const stroke = {
    stroke: color,
    strokeWidth: active ? 2.1 : 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const ToneSvg = toneSvg[tone];
  return (
    <ToneSvg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {glyph(name, stroke, color, active)}
    </ToneSvg>
  );
}

type Stroke = {
  stroke: string;
  strokeWidth: number;
  strokeLinecap: 'round';
  strokeLinejoin: 'round';
  fill: string;
};

function glyph(name: IconName, paint: Stroke, color: string, active: boolean) {
  switch (name) {
    case 'timer':
      return (
        <>
          <Circle cx={12} cy={13.5} r={7.5} {...paint} />
          <Line x1={12} y1={6} x2={12} y2={3.5} {...paint} />
          <Line x1={9.5} y1={3} x2={14.5} y2={3} {...paint} />
          <Line x1={12} y1={13.5} x2={12} y2={9.5} {...paint} />
        </>
      );
    case 'times':
      return (
        <>
          <Line x1={4} y1={7} x2={20} y2={7} {...paint} />
          <Line x1={4} y1={12} x2={20} y2={12} {...paint} />
          <Line x1={4} y1={17} x2={14} y2={17} {...paint} />
        </>
      );
    case 'stats':
      return (
        <>
          <Polyline points="3.5,17.5 9,11 13,14 20.5,5.5" {...paint} />
          {active ? <Circle cx={20.5} cy={5.5} r={1.6} fill={color} /> : null}
        </>
      );
    case 'train':
      // A dart in the target, its point in the middle and the feathers outside.
      return (
        <>
          <Circle cx={10.8} cy={13.2} r={7} {...paint} />
          <Circle cx={10.8} cy={13.2} r={3.6} {...paint} />
          <Line x1={10.8} y1={13.2} x2={20} y2={4} {...paint} />
          <Polyline points="13,13.2 10.8,13.2 10.8,11" {...paint} />
          <Polyline points="17.8,3.6 17.8,6.2 20.4,6.2" {...paint} />
        </>
      );
    case 'settings':
      return (
        <>
          <Line x1={4} y1={8} x2={20} y2={8} {...paint} />
          <Line x1={4} y1={16} x2={20} y2={16} {...paint} />
          <Circle cx={9} cy={8} r={2.4} {...paint} fill={paint.stroke} />
          <Circle cx={15} cy={16} r={2.4} {...paint} fill={paint.stroke} />
        </>
      );
    case 'keyboard':
      return (
        <>
          <Rect x={2.8} y={5.8} width={18.4} height={12.4} rx={2.5} {...paint} />
          {[7.4, 12, 16.6].map((x) => (
            <Circle key={x} cx={x} cy={10} r={1.1} fill={color} />
          ))}
          <Line x1={8.8} y1={14.4} x2={15.2} y2={14.4} {...paint} />
        </>
      );
    case 'check':
      return <Polyline points="5,12.5 10,17 19,7.5" {...paint} />;
    case 'copy':
      // Two sheets, one over the other.
      return (
        <>
          <Rect x={8.5} y={8.5} width={12} height={12} rx={2.5} {...paint} />
          <Path d="M15.5 5.5v-0.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h0.5" {...paint} />
        </>
      );
    case 'more':
      // What else a row can do: three dots, as quiet as the line icons.
      return (
        <>
          {[6, 12, 18].map((x) => (
            <Circle key={x} cx={x} cy={12} r={1.5} fill={color} />
          ))}
        </>
      );
    case 'trash':
      return (
        <>
          <Line x1={4.5} y1={6.5} x2={19.5} y2={6.5} {...paint} />
          <Path d="M9.5 6.5V4.5h5v2" {...paint} />
          <Path d="M6.5 6.5l1 13a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-13" {...paint} />
          <Line x1={10.5} y1={10.5} x2={10.5} y2={17} {...paint} />
          <Line x1={13.5} y1={10.5} x2={13.5} y2={17} {...paint} />
        </>
      );
    case 'chevron':
      return <Polyline points="9.5,5.5 16,12 9.5,18.5" {...paint} />;
    case 'back':
      return <Polyline points="14.5,5.5 8,12 14.5,18.5" {...paint} />;
    case 'choose':
      return (
        <>
          <Polyline points="8,9.5 12,5.5 16,9.5" {...paint} />
          <Polyline points="8,14.5 12,18.5 16,14.5" {...paint} />
        </>
      );
    case 'search':
      return (
        <>
          <Circle cx={10.5} cy={10.5} r={6} {...paint} />
          <Line x1={15} y1={15} x2={19.5} y2={19.5} {...paint} />
        </>
      );
    case 'filter':
      return (
        <>
          <Line x1={4} y1={7} x2={20} y2={7} {...paint} />
          <Line x1={7} y1={12} x2={17} y2={12} {...paint} />
          <Line x1={10} y1={17} x2={14} y2={17} {...paint} />
        </>
      );
    case 'bluetooth':
      return <Polyline points="7,7.5 17,16.5 12,21 12,3 17,7.5 7,16.5" {...paint} />;
    case 'account':
      return (
        <>
          <Circle cx={12} cy={8} r={3.9} {...paint} fill={active ? color : 'none'} />
          <Path
            d={`M4.6 20.2c.6-4 3.6-6.2 7.4-6.2s6.8 2.2 7.4 6.2${active ? 'z' : ''}`}
            {...paint}
            fill={active ? color : 'none'}
          />
        </>
      );
    case 'warning':
      return (
        <>
          <Path d="M12 4.2 21 19.5H3Z" {...paint} />
          <Line x1={12} y1={10} x2={12} y2={14} {...paint} />
          <Circle cx={12} cy={16.8} r={0.4} {...paint} fill={color} />
        </>
      );
    case 'plus':
      return (
        <>
          <Line x1={12} y1={5.5} x2={12} y2={18.5} {...paint} />
          <Line x1={5.5} y1={12} x2={18.5} y2={12} {...paint} />
        </>
      );
    case 'close':
      return (
        <>
          <Line x1={6.5} y1={6.5} x2={17.5} y2={17.5} {...paint} />
          <Line x1={17.5} y1={6.5} x2={6.5} y2={17.5} {...paint} />
        </>
      );
  }
}
