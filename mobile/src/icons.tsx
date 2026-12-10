import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'flame' | 'play' | 'check' | 'x' | 'plus' | 'search' | 'home' | 'grid' | 'layers' | 'user'
  | 'clock' | 'back' | 'spark' | 'lock' | 'ext' | 'right' | 'skip' | 'trophy' | 'eye' | 'trash'
  | 'link' | 'note' | 'inbox';

type Props = { name: IconName; size?: number; color: string; fill?: boolean; stroke?: number };

export function Icon({ name, size = 22, color, fill = false, stroke = 1.8 }: Props) {
  const p = {
    stroke: fill ? 'none' : color,
    fill: fill ? color : 'none',
    strokeWidth: stroke,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {shapes(name, p)}
    </Svg>
  );
}

function shapes(n: IconName, p: object) {
  switch (n) {
    case 'flame':
      return <Path {...p} d="M12 2.5c.8 3 4.5 5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-1.7.8-3 1.8-4 .2 1.3.9 2 1.7 2.2C11 8.6 10.8 5.2 12 2.5Z" />;
    case 'play':
      return <Path {...p} d="M8 5v14l11-7z" />;
    case 'check':
      return <Path {...p} d="M5 12.5l4.5 4.5L19 7.5" />;
    case 'x':
      return <Path {...p} d="M6 6l12 12M18 6L6 18" />;
    case 'plus':
      return <Path {...p} d="M12 5v14M5 12h14" />;
    case 'search':
      return (
        <>
          <Circle {...p} cx="11" cy="11" r="6.5" />
          <Path {...p} d="m20 20-4-4" />
        </>
      );
    case 'home':
      return (
        <>
          <Path {...p} d="M3 11l9-8 9 8" />
          <Path {...p} d="M5 9.5V20h14V9.5" />
        </>
      );
    case 'grid':
      return (
        <>
          <Rect {...p} x="4" y="4" width="6.5" height="6.5" rx="1.5" />
          <Rect {...p} x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
          <Rect {...p} x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
          <Rect {...p} x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
        </>
      );
    case 'layers':
      return (
        <>
          <Path {...p} d="M4 8l8-4 8 4-8 4-8-4Z" />
          <Path {...p} d="M4 12l8 4 8-4" />
          <Path {...p} d="M4 16l8 4 8-4" />
        </>
      );
    case 'user':
      return (
        <>
          <Circle {...p} cx="12" cy="8" r="4" />
          <Path {...p} d="M4 21a8 8 0 0 1 16 0" />
        </>
      );
    case 'clock':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Path {...p} d="M12 7v5l3 2" />
        </>
      );
    case 'back':
      return <Path {...p} d="m15 18-6-6 6-6" />;
    case 'spark':
      return <Path {...p} d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />;
    case 'lock':
      return (
        <>
          <Rect {...p} x="5" y="11" width="14" height="9" rx="2" />
          <Path {...p} d="M8 11V8a4 4 0 0 1 8 0v3" />
        </>
      );
    case 'ext':
      return <Path {...p} d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />;
    case 'right':
      return <Path {...p} d="m9 6 6 6-6 6" />;
    case 'skip':
      return <Path {...p} d="M5 5l9 7-9 7zM18 5v14" />;
    case 'trophy':
      return (
        <>
          <Path {...p} d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <Path {...p} d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8" />
        </>
      );
    case 'eye':
      return (
        <>
          <Path {...p} d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <Circle {...p} cx="12" cy="12" r="3" />
        </>
      );
    case 'trash':
      return <Path {...p} d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />;
    case 'link':
      return <Path {...p} d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />;
    case 'note':
      return <Path {...p} d="M5 4h14v16H5zM8 9h8M8 13h8M8 17h5" />;
    case 'inbox':
      return (
        <>
          <Path {...p} d="M4 13l2.5-8h11L20 13v6H4z" />
          <Path {...p} d="M4 13h4.5a3.5 3.5 0 0 0 7 0H20" />
        </>
      );
  }
}
