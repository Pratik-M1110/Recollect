// Recollect is dark only: a bold editorial look with big cover images. LIGHT is kept only as the type shape.
import { createContext, useContext } from 'react';

const LIGHT = {
  dark: false,
  bg: '#f6f7f9',
  surface: '#ffffff',
  surface2: '#eef1f5',
  ink: '#0f172a',
  ink2: '#334155',
  muted: '#64748b',
  line: '#e2e8f0',
  accent: '#2563eb',
  accentSoft: '#e8f0fe',
  onAccent: '#ffffff',
  ok: '#16a34a',
  warm: 'rgba(255,240,205,0.78)', // "Did you know?" cards
  warmInk: '#92400e',
  soft: ['#e8f0fe', '#fde8ef', '#e6f6ee', '#fff1e0', '#efe9fd', '#e3f4f7', '#fdf3d8', '#ece9e4'],
  // Glass: see-through surfaces over the soft colour glow behind every screen.
  glass: 'rgba(255,255,255,0.66)',
  glassStrong: '#ffffff',
  glassLine: 'rgba(255,255,255,0.95)',
  glassEdge: 'rgba(15,23,42,0.08)',
  glow: ['#7aa7ff', '#c9a7ff', '#ffb3d1'],
  accent2: '#7c4dff',
};

export type Theme = typeof LIGHT;

// Bold dark editorial: near-black, solid glass surfaces, white type, one soft ice-blue accent (like the star sky).
const DARK: Theme = {
  dark: true,
  bg: '#050506',
  surface: '#131316',
  surface2: '#1d1d22',
  ink: '#ffffff',
  ink2: '#d6d6dc',
  muted: '#8d8d97',
  line: '#26262c',
  accent: '#8fb0ff',
  accentSoft: '#141a2a',
  onAccent: '#0b0b0d',
  ok: '#3ddc84',
  warm: '#1c1710',
  warmInk: '#ffc24b',
  soft: ['#16181d', '#1a1c22', '#15191c', '#1b1a1a', '#171a21', '#14191b', '#1a1a18', '#19181b'],
  // "glass" is now a solid card surface with a hairline edge (kept as names so every screen follows).
  glass: '#131316',
  glassStrong: '#0b0b0d',
  glassLine: 'rgba(255,255,255,0.06)',
  glassEdge: 'rgba(255,255,255,0.06)',
  glow: ['#8fb0ff', '#cfe0ff', '#ffffff'],
  accent2: '#8fb0ff',
};

export type ThemeMode = 'system' | 'light' | 'dark';

/** The app is dark only now; the old setting is ignored. */
export function themeFor(_mode: ThemeMode, _system: 'light' | 'dark' | null | undefined): Theme {
  return DARK;
}

const ThemeCtx = createContext<Theme>(DARK);
export const ThemeProvider = ThemeCtx.Provider;

export function useTheme(): Theme {
  return useContext(ThemeCtx);
}

export const F = {
  regular: 'HankenGrotesk_400Regular',
  medium: 'HankenGrotesk_500Medium',
  semi: 'HankenGrotesk_600SemiBold',
  bold: 'HankenGrotesk_700Bold',
  heavy: 'BricolageGrotesque_700Bold',
};

/** Hex colour with alpha, e.g. alpha('#2563eb', 0.15). */
export function alpha(hex: string, a: number): string {
  const n = Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, '0');
  return hex + n;
}

/** Soft background per topic for covers that haven't loaded yet. */
export function softFor(t: Theme, key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return t.soft[Math.abs(h) % t.soft.length];
}
