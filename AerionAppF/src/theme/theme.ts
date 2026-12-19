import {AQI_COLORS, COLORS} from './colors';
import {
  ENERGETIC_CURVE,
  MOTION,
  POPUP_MOTION,
  PRESS_EASE_OUT,
  SPLASH_EASE_IN,
  SPLASH_EASE_OUT,
  SPLASH_MOTION,
  TRANSITION_MOTION,
  bannerEnter,
  bannerExit,
  fluidLayout,
  heroReveal,
  isReducedMotionEnabled,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
  stepSlideEntry,
  tooltipEnter,
  tooltipExit,
  useReducedMotion,
  zoomPopEntry,
  zoomPopExit,
} from './motion';
import {FONT_FAMILIES, TYPOGRAPHY} from './typography';

export {
  AQI_COLORS,
  COLORS,
  ENERGETIC_CURVE,
  FONT_FAMILIES,
  MOTION,
  POPUP_MOTION,
  PRESS_EASE_OUT,
  SPLASH_EASE_IN,
  SPLASH_EASE_OUT,
  SPLASH_MOTION,
  TRANSITION_MOTION,
  TYPOGRAPHY,
  bannerEnter,
  bannerExit,
  fluidLayout,
  heroReveal,
  isReducedMotionEnabled,
  smoothFadeIn,
  smoothFadeOut,
  staggeredEntry,
  stepSlideEntry,
  tooltipEnter,
  tooltipExit,
  useReducedMotion,
  zoomPopEntry,
  zoomPopExit,
};
export const FONTS = FONT_FAMILIES;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 44,
} as const;

export const RADII = {
  sm: 12,
  md: 18,
  lg: 24,
  squircle: 30,
  xl: 36,
  full: 9999,
} as const;

export const SHADOWS = {
  /** Subtle ambient shadow reserved strictly for floating dock and modal overlays */
  floatingDock: {
    shadowColor: COLORS.black,
    shadowOffset: {width: 0, height: 10},
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 10,
  },
  subtle: {
    shadowColor: COLORS.black,
    shadowOffset: {width: 0, height: 3},
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  elevated: {
    shadowColor: COLORS.black,
    shadowOffset: {width: 0, height: 12},
    shadowOpacity: 0.14,
    shadowRadius: 28,
    elevation: 12,
  },
} as const;
