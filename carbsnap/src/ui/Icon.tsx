import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { brand } from './tokens';

export type IconName = 'today' | 'camera' | 'log' | 'family' | 'mic' | 'plus' | 'close' | 'alert' | 'check' | 'arrowUp' | 'arrowDown' | 'chevron' | 'back' | 'settings' | 'export' | 'plate' | 'gallery' | 'trendFlat' | 'trendUpSlight' | 'trendDownSlight' | 'person' | 'search' | 'bolt' | 'syringe' | 'clock' | 'minus';

/** Stroke icons (24×24) with a yolk behind the part that matters when `accent` is on. Decorative: the caller gives the label. */
export function Icon({ name, size = 24, color, accent }: { name: IconName; size?: number; color: string; accent?: boolean }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {accent && name === 'today' && <Path d="M3.5 10h17v7.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3z" fill={brand.yolk} />}
      {accent && name === 'camera' && <Circle cx={12} cy={12.8} r={3.6} fill={brand.yolk} />}
      {accent && name === 'log' && <Rect x={3} y={9} width={18} height={6} rx={3} fill={brand.yolk} />}
      {accent && name === 'family' && (<><Circle cx={9} cy={8} r={3} fill={brand.yolk} /><Circle cx={17} cy={9.5} r={2.3} fill={brand.yolk} /></>)}
      {accent && name === 'plate' && <Circle cx={12} cy={12} r={4.5} fill={brand.yolk} />}
      {accent && name === 'clock' && <Path d="M12 12V3.5A8.5 8.5 0 0 1 19.4 16.2z" fill={brand.yolk} />}
      {accent && name === 'syringe' && <Path d="M15 6l3 3-9 9H6v-3z" fill={brand.yolk} />}
      {name === 'today' && (<><Rect x={3.5} y={5} width={17} height={15.5} rx={3} {...p} /><Path d="M3.5 10h17M8 3v4M16 3v4" {...p} /></>)}
      {name === 'camera' && (<><Path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5z" {...p} /><Circle cx={12} cy={12.8} r={3.6} {...p} /></>)}
      {name === 'log' && <Path d="M5 6h14M5 12h14M5 18h9" {...p} />}
      {name === 'family' && (<><Circle cx={9} cy={8} r={3} {...p} /><Circle cx={17} cy={9.5} r={2.3} {...p} /><Path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M14.8 14.6c.7-.4 1.4-.6 2.2-.6 2 0 3.5 1.4 3.9 4" {...p} /></>)}
      {name === 'mic' && (<><Rect x={9} y={3.5} width={6} height={11} rx={3} {...p} /><Path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" {...p} /></>)}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === 'close' && <Path d="M6 6l12 12M18 6L6 18" {...p} />}
      {name === 'alert' && (<><Path d="M12 3.5l9.5 16.5h-19z" {...p} /><Path d="M12 10v4.5M12 17.3v.2" {...p} /></>)}
      {name === 'check' && <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />}
      {name === 'arrowUp' && <Path d="M12 19V5M6 11l6-6 6 6" {...p} />}
      {name === 'arrowDown' && <Path d="M12 5v14M6 13l6 6 6-6" {...p} />}
      {name === 'chevron' && <Path d="M15 6l-6 6 6 6" {...p} />}
      {name === 'settings' && (<><Path d="M4 8h9.5M18.5 8H20M4 16h1.5M10.5 16H20" {...p} /><Circle cx={16} cy={8} r={2.5} {...p} /><Circle cx={8} cy={16} r={2.5} {...p} /></>)}
      {name === 'back' && <Path d="M9 6l6 6-6 6" {...p} />}
      {name === 'plate' && (<><Circle cx={12} cy={12} r={8.5} {...p} /><Circle cx={12} cy={12} r={4.5} {...p} /></>)}
      {name === 'gallery' && (<><Rect x={3.5} y={4.5} width={17} height={15} rx={2.5} {...p} /><Circle cx={9} cy={9.5} r={1.6} {...p} /><Path d="M4 17l5-4.5 4 3.5 3-2.5 4.5 3.5" {...p} /></>)}
      {name === 'trendFlat' && <Path d="M20 12H5M10 7l-5 5 5 5" {...p} />}
      {name === 'trendUpSlight' && <Path d="M19 16L6 8M12 7.5H6v6" {...p} />}
      {name === 'trendDownSlight' && <Path d="M19 8L6 16M12 16.5H6v-6" {...p} />}
      {name === 'person' && (<><Circle cx={12} cy={8.5} r={3.5} {...p} /><Path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" {...p} /></>)}
      {name === 'search' && (<><Circle cx={11} cy={11} r={6} {...p} /><Path d="M15.5 15.5L20 20" {...p} /></>)}
      {name === 'bolt' && <Path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" {...p} />}
      {name === 'syringe' && <Path d="M18 3l3 3M19.5 4.5l-3 3M13.5 4.5l6 6M15 6l-9 9v3h3l9-9M6 18l-3 3M10.5 10.5l2.5 2.5" {...p} />}
      {name === 'clock' && (<><Circle cx={12} cy={12} r={8.5} {...p} /><Path d="M12 7.5V12l3 2" {...p} /></>)}
      {name === 'minus' && <Path d="M5 12h14" {...p} />}
      {name === 'export' && <Path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" {...p} />}
    </Svg>
  );
}
