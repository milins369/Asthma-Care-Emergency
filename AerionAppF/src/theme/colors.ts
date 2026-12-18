/**
 * Aerion Brand Palette + derived low-opacity rgba tints, diffused ambient glows,
 * frosted glass, Green-to-Red AQI spectrum, Emergency Red SOS, and inline red validation.
 */
export const COLORS = {
  primaryAccent: '#A8CFF0', // Primary Soft Air Blue
  neutral: '#BABABA', // Cool Neutral Grey
  warmAlert: '#FFECB5', // Warm Highlight / Sand Accent
  white: '#FFFFFF', // Pure Canvas White
  black: '#000000', // Deep Ink / Splash Black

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

/**
 * Ambient Green-to-Red AQI Spectrum (Green -> Light Green -> Amber -> Light Red -> Red -> Deep Red).
 */
export const AQI_COLORS = {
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
