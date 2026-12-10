// Visual language from the "Recollect Prototype" design: a darkroom feel —
// film frames, frame numbers (№ 0012) and a red "safelight" accent.
import { useColorScheme } from 'react-native';

/** A category is yours: the defaults below, your Instagram folder names, or ones you add. */
export type Cat = { id: string; name: string; color: number; position: number };

export const DEFAULT_CATS: Cat[] = [
  { id: 'fit', name: 'Fitness', color: 0, position: 0 },
  { id: 'food', name: 'Food', color: 1, position: 1 },
  { id: 'code', name: 'Coding', color: 2, position: 2 },
  { id: 'place', name: 'Places', color: 3, position: 3 },
  { id: 'money', name: 'Money', color: 4, position: 4 },
  { id: 'ideas', name: 'Ideas', color: 5, position: 5 },
];

const PALETTE_LIGHT = ['#c2417a', '#b7791f', '#3b6fd8', '#12877a', '#4c8a2b', '#7a4fd0', '#d4502a', '#0f7ea8', '#a33ea1', '#5f7d14', '#b0434f', '#2f6f62'];
const PALETTE_DARK = ['#f06fa5', '#e8b04a', '#7aa2ff', '#3ccbb8', '#9ccc5a', '#b39bff', '#ff8a5c', '#4fc3f7', '#e07de0', '#c0dc5a', '#ff7f8c', '#6fd3be'];
export const PALETTE_SIZE = PALETTE_LIGHT.length;

const light = {
  bg: '#f5f6f7',
  surface: '#ffffff',
  surface2: '#eceff1',
  ink: '#14181c',
  muted: '#58626a',
  line: '#dce1e5',
  accent: '#d7321a',
  onAccent: '#ffffff',
  gold: '#a8690c',
  sealed: '#0e0f10',
  ok: '#12877a',
  palette: PALETTE_LIGHT,
  unsorted: '#6b7680',
  dark: false,
};

const dark: typeof light = {
  bg: '#111315',
  surface: '#1a1d20',
  surface2: '#23272b',
  ink: '#f1f3f4',
  muted: '#98a2a9',
  line: '#2b3034',
  accent: '#ff6a47',
  onAccent: '#1b0904',
  gold: '#f2b84b',
  sealed: '#0b0c0d',
  ok: '#3ccbb8',
  palette: PALETTE_DARK,
  unsorted: '#8a949c',
  dark: true,
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const F = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  body: 'HankenGrotesk_400Regular',
  bodyMed: 'HankenGrotesk_500Medium',
  bodySemi: 'HankenGrotesk_600SemiBold',
  bodyBold: 'HankenGrotesk_700Bold',
  mono: 'DMMono_400Regular',
  monoMed: 'DMMono_500Medium',
};

/** Hex colour with alpha, e.g. alpha('#d7321a', 0.15). */
export function alpha(hex: string, a: number): string {
  const n = Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, '0');
  return hex + n;
}

export function paletteColor(t: Theme, colorIndex: number | undefined | null): string {
  return colorIndex == null ? t.unsorted : t.palette[((colorIndex % PALETTE_SIZE) + PALETTE_SIZE) % PALETTE_SIZE];
}
