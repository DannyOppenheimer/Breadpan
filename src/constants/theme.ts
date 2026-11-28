/**
 * App colors for light and dark mode, drawn from the bakery: flour and crumb
 * for surfaces, crust browns for text, a toasted orange for actions. Light mode
 * is a fresh loaf; dark mode is the toast. The raw art palette lives in
 * `@/constants/brand`.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#3B2414',
    background: '#FBF3E4',
    backgroundElement: '#F4E5C8',
    backgroundSelected: '#EAD3A8',
    textSecondary: '#85644A',
    tint: '#B4561A',
    /** Text and icons drawn on top of `tint`. */
    onTint: '#FFFFFF',
    accent: '#E9A94B',
    positive: '#4F7F2A',
    negative: '#B83A26',
  },
  dark: {
    text: '#F8EBD6',
    background: '#1C130D',
    backgroundElement: '#2B1E15',
    backgroundSelected: '#3C2B1E',
    textSecondary: '#C4A788',
    tint: '#EE9445',
    onTint: '#2A1608',
    accent: '#F2C063',
    positive: '#93C96E',
    negative: '#FF7E68',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
