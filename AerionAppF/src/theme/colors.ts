/**
 * Aerion Brand Palette — Light & Dark modes sharing identical TypeScript keys.
 * Light mode values are kept 100% unchanged. Dark mode uses calm stepped elevation
 * surfaces (#121417 -> #1C1F24 -> #262A31 -> #30353D) with zero pure #000000
 * backgrounds and zero glaring #FFFFFF body text.
 */
export const LIGHT_COLORS = {
  primaryAccent: '#A8CFF0', // Primary Soft Air Blue
  neutral: '#BABABA', // Cool Neutral Grey
  warmAlert: '#FFECB5', // Warm Highlight / Sand Accent
  white: '#FFFFFF', // Pure Canvas White
  black: '#000000', // Deep Ink / Splash Black

  // Semantic elevation surfaces (light keeps crisp white canvas)
  canvas: '#FFFFFF',
  surface1: '#F6F7F9',
  surface2: '#FFFFFF',
  surface3: '#FFFFFF',
  headerGlass: 'rgba(255, 255, 255, 0.84)',
  ctaBg: '#000000',
  ctaText: '#FFFFFF',
  emergencyOnFill: '#FFFFFF',
  emergencyBorder: 'rgba(211, 47, 47, 0.24)',
  cardBorderSubtle: 'rgba(0, 0, 0, 0.06)',
  modalBorderSubtle: 'rgba(168, 207, 240, 0.35)',

  // Feature-specific semantic tokens
  wearableCardBg: '#111418',
  wearableBlue: '#7BC4FF',
  wearableGreen: '#7BE0A4',
  wearableAmber: '#FFB74D',
  wearablePink: '#FF4E6D',
  breathworkSurface: '#0B1410',
  breathworkSurfaceAlt: '#11221A',
  breathworkAccent: '#A4E4BC',
  medicationsSurface: '#E9F8EE',
  medicationsAccent: '#1E8E4E',
  voiceCallSurface: '#000000',
  voiceCallSurfaceAlt: '#111B24',
  voiceCallAccent: '#A8CFF0',
  inhalerAccent: '#4B8ECC',
  githubIcon: '#181717',
  linkedinIcon: '#0A66C2',

  // Soft tonal fills & ambient glows
  tonalNeutral: 'rgba(186, 186, 186, 0.14)',
  tonalNeutralPressed: 'rgba(186, 186, 186, 0.24)',
  tonalBlue: 'rgba(168, 207, 240, 0.22)',
  tonalBlueStrong: 'rgba(168, 207, 240, 0.36)',
  tonalBlueGlow: 'rgba(168, 207, 240, 0.48)',
  tonalWarm: 'rgba(255, 236, 181, 0.45)',
  tonalWarmStrong: 'rgba(255, 236, 181, 0.72)',

  // Minimal hairlines & subtle borders
  hairline: 'rgba(0, 0, 0, 0.09)',
  hairlineStrong: 'rgba(0, 0, 0, 0.16)',
  subtleBorder: 'rgba(186, 186, 186, 0.45)',

  // Frosted floating glass & overlays
  frostedGlass: 'rgba(255, 255, 255, 0.92)',
  frostedGlassBorder: 'rgba(0, 0, 0, 0.09)',
  overlayBackdrop: 'rgba(0, 0, 0, 0.46)',

  // Typographic ink levels (darkened for crisp readability across ambient canvas)
  textPrimary: '#000000',
  textSecondary: 'rgba(0, 0, 0, 0.86)',
  textMuted: 'rgba(0, 0, 0, 0.68)',

  // Emergency Red shades (SOS swipe, Emergency modal & validation errors)
  emergencyRed: '#D32F2F',
  emergencyRedMid: '#E53935',
  emergencyRedDeep: '#B71C1C',
  emergencyRedSoft: '#FDECEA',
  emergencyRedGlow: 'rgba(229, 57, 53, 0.34)',
  emergencyRedDeepGlow: 'rgba(183, 28, 28, 0.48)',
  errorRed: '#D32F2F',
  errorSurface: 'rgba(211, 47, 47, 0.08)',

  // Compatibility aliases
  softBlueSurface: 'rgba(168, 207, 240, 0.22)',
  softBlueBorder: 'rgba(168, 207, 240, 0.65)',
  warmAlertSoft: 'rgba(255, 236, 181, 0.45)',
  surfaceMuted: 'rgba(186, 186, 186, 0.14)',
} as const;

export type ThemeColors = {
  [K in keyof typeof LIGHT_COLORS]: string;
};

export const DARK_COLORS: ThemeColors = {
  primaryAccent: '#9BC2E5', // Desaturated Soft Air Blue
  neutral: '#9DA4AE', // Muted Neutral
  warmAlert: '#EBD9A8', // Warm Sand Ambient Glow
  white: '#1C1F24', // Surface 1 (so legacy white cards elevate cleanly on #121417 canvas)
  black: '#E6E8EB', // Primary softened light ink

  // Elevation Surfaces (Lighter = Higher)
  canvas: '#121417', // Level 0
  surface1: '#1C1F24', // Level 1
  surface2: '#262A31', // Level 2
  surface3: '#30353D', // Level 3
  headerGlass: 'rgba(24, 28, 34, 0.84)',
  ctaBg: '#E6E8EB',
  ctaText: '#121417',
  emergencyOnFill: '#121417',
  emergencyBorder: 'rgba(229, 122, 120, 0.28)',
  cardBorderSubtle: 'rgba(255, 255, 255, 0.08)',
  modalBorderSubtle: 'rgba(155, 194, 229, 0.22)',

  // Feature-specific tokens
  wearableCardBg: '#1C1F24',
  wearableBlue: '#88C5F2',
  wearableGreen: '#82CFA1',
  wearableAmber: '#E2B45C',
  wearablePink: '#E57A8C',
  breathworkSurface: '#16241D',
  breathworkSurfaceAlt: '#1D3026',
  breathworkAccent: '#7AC698',
  medicationsSurface: '#17261E',
  medicationsAccent: '#7CC999',
  voiceCallSurface: '#18232E',
  voiceCallSurfaceAlt: '#1F2E3D',
  voiceCallAccent: '#86BCE8',
  inhalerAccent: '#7FB5E6',
  githubIcon: '#E6E8EB',
  linkedinIcon: '#68A8E8',

  // Soft tonal fills & ambient glows (softened ~35% on dark)
  tonalNeutral: 'rgba(186, 186, 186, 0.12)',
  tonalNeutralPressed: 'rgba(186, 186, 186, 0.18)',
  tonalBlue: 'rgba(155, 194, 229, 0.14)',
  tonalBlueStrong: 'rgba(155, 194, 229, 0.22)',
  tonalBlueGlow: 'rgba(155, 194, 229, 0.28)',
  tonalWarm: 'rgba(235, 217, 168, 0.12)',
  tonalWarmStrong: 'rgba(235, 217, 168, 0.20)',

  // Minimal hairlines & subtle borders
  hairline: 'rgba(255, 255, 255, 0.09)',
  hairlineStrong: 'rgba(255, 255, 255, 0.16)',
  subtleBorder: 'rgba(255, 255, 255, 0.12)',

  // Frosted floating glass & overlays
  frostedGlass: 'rgba(24, 28, 34, 0.84)',
  frostedGlassBorder: 'rgba(255, 255, 255, 0.09)',
  overlayBackdrop: 'rgba(0, 0, 0, 0.68)',

  // Softened Typography (no glaring #FFFFFF body text)
  textPrimary: '#E6E8EB',
  textSecondary: '#C4CAD4',
  textMuted: '#9DA4AE',

  // Emergency SOS & Validation Red (Dark-safe & WCAG AA)
  emergencyRed: '#E57A78',
  emergencyRedMid: '#E57A78',
  emergencyRedDeep: '#8E2A2A',
  emergencyRedSoft: '#2B1B1D',
  emergencyRedGlow: 'rgba(229, 122, 120, 0.24)',
  emergencyRedDeepGlow: 'rgba(142, 42, 42, 0.42)',
  errorRed: '#E57A78',
  errorSurface: '#2B1B1D',

  // Compatibility aliases
  softBlueSurface: 'rgba(155, 194, 229, 0.14)',
  softBlueBorder: 'rgba(155, 194, 229, 0.30)',
  warmAlertSoft: 'rgba(235, 217, 168, 0.12)',
  surfaceMuted: 'rgba(186, 186, 186, 0.12)',
};

// Backward-compatible light export
export const COLORS = LIGHT_COLORS;

/**
 * Ambient Green-to-Red AQI Spectrum (Light & Dark palettes, identical keys).
 */
export const LIGHT_AQI_COLORS = {
  goodSurface: '#E8F5E9',
  goodGlow: 'rgba(46, 125, 50, 0.32)',
  goodBadge: '#2E7D32',
  goodBadgeText: '#FFFFFF',
  goodText: '#1B5E20',
  goodScore: '#1B5E20',
  goodSegment: '#2E7D32',

  moderateSurface: '#F1F8E9',
  moderateGlow: 'rgba(124, 179, 66, 0.32)',
  moderateBadge: '#C5E1A5',
  moderateBadgeText: '#1B5E20',
  moderateText: '#33691E',
  moderateScore: '#33691E',
  moderateSegment: '#7CB342',

  sensitiveSurface: '#FFF8E1',
  sensitiveGlow: 'rgba(255, 179, 0, 0.34)',
  sensitiveBadge: '#FFCA28',
  sensitiveBadgeText: '#000000',
  sensitiveText: '#5D2900',
  sensitiveScore: '#B26A00',
  sensitiveSegment: '#FFB300',

  unhealthySurface: '#FFEBEE',
  unhealthyGlow: 'rgba(239, 83, 80, 0.34)',
  unhealthyBadge: '#EF5350',
  unhealthyBadgeText: '#FFFFFF',
  unhealthyText: '#7F0000',
  unhealthyScore: '#C62828',
  unhealthySegment: '#EF5350',

  veryUnhealthySurface: '#FFE0E3',
  veryUnhealthyGlow: 'rgba(211, 47, 47, 0.40)',
  veryUnhealthyBadge: '#D32F2F',
  veryUnhealthyBadgeText: '#FFFFFF',
  veryUnhealthyText: '#7F0000',
  veryUnhealthyScore: '#B71C1C',
  veryUnhealthySegment: '#D32F2F',

  hazardousSurface: '#B71C1C',
  hazardousGlow: 'rgba(255, 205, 210, 0.32)',
  hazardousBadge: '#FFEBEE',
  hazardousBadgeText: '#B71C1C',
  hazardousText: '#FFFFFF',
  hazardousScore: '#FFFFFF',
  hazardousSegment: '#8E0000',
} as const;

export type AqiPalette = {
  [K in keyof typeof LIGHT_AQI_COLORS]: string;
};

export const DARK_AQI_COLORS: AqiPalette = {
  goodSurface: '#17251D',
  goodGlow: 'rgba(105, 184, 132, 0.22)',
  goodBadge: '#69B884',
  goodBadgeText: '#121417',
  goodText: '#8FD4A4',
  goodScore: '#8FD4A4',
  goodSegment: '#69B884',

  moderateSurface: '#1F2618',
  moderateGlow: 'rgba(163, 201, 110, 0.22)',
  moderateBadge: '#A3C96E',
  moderateBadgeText: '#121417',
  moderateText: '#BDDC8E',
  moderateScore: '#BDDC8E',
  moderateSegment: '#A3C96E',

  sensitiveSurface: '#282115',
  sensitiveGlow: 'rgba(226, 180, 92, 0.22)',
  sensitiveBadge: '#E2B45C',
  sensitiveBadgeText: '#121417',
  sensitiveText: '#F0CA7D',
  sensitiveScore: '#F0CA7D',
  sensitiveSegment: '#E2B45C',

  unhealthySurface: '#2A191B',
  unhealthyGlow: 'rgba(229, 122, 120, 0.24)',
  unhealthyBadge: '#E57A78',
  unhealthyBadgeText: '#121417',
  unhealthyText: '#F29B99',
  unhealthyScore: '#F29B99',
  unhealthySegment: '#E57A78',

  veryUnhealthySurface: '#30171C',
  veryUnhealthyGlow: 'rgba(222, 106, 115, 0.26)',
  veryUnhealthyBadge: '#DE6A73',
  veryUnhealthyBadgeText: '#121417',
  veryUnhealthyText: '#F5959D',
  veryUnhealthyScore: '#F5959D',
  veryUnhealthySegment: '#DE6A73',

  hazardousSurface: '#5C1D22',
  hazardousGlow: 'rgba(242, 212, 214, 0.20)',
  hazardousBadge: '#F2D4D6',
  hazardousBadgeText: '#3A1014',
  hazardousText: '#F5E6E7',
  hazardousScore: '#F5E6E7',
  hazardousSegment: '#B83B44',
};

export const AQI_COLORS = LIGHT_AQI_COLORS;
