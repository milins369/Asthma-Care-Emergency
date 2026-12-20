import {COLORS} from './colors';

export const FONT_FAMILIES = {
  /**
   * Amazon Ember Heavy — extracted to match the Aerion logo wordmark weight,
   * reserved strictly for headings across the app.
   */
  heading: 'AmazonEmber-Heavy',
  /**
   * Amazon Ember Bold — used for UI labels, inner features (Voice/Breathwork/FAQs),
   * and crisp readable text.
   */
  title: 'AmazonEmber-Bold',
  /**
   * Amazon Ember Bold — consistent readable body font across the app.
   */
  body: 'AmazonEmber-Bold',
} as const;

export const TYPOGRAPHY = {
  // --- Amazon Ember Heavy (Headings matching Aerion logo image) ---
  aqiHeroNumber: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 56,
    lineHeight: 62,
    letterSpacing: -1.0,
    includeFontPadding: false,
    color: COLORS.black,
  },
  heroDisplay: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.4,
    includeFontPadding: false,
    color: COLORS.black,
  },
  heroTitle: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.35,
    includeFontPadding: false,
    color: COLORS.black,
  },
  screenHeader: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.2,
    includeFontPadding: false,
    color: COLORS.black,
  },
  brandWordmark: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -0.5,
    includeFontPadding: false,
    color: COLORS.black,
  },
  brandWordmarkInline: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.3,
    includeFontPadding: false,
    color: COLORS.black,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 19,
    lineHeight: 25,
    letterSpacing: -0.15,
    includeFontPadding: false,
    color: COLORS.black,
  },
  topicTitle: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.25,
    includeFontPadding: false,
    color: COLORS.black,
  },
  cardTitle: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 17,
    lineHeight: 23,
    includeFontPadding: false,
    color: COLORS.black,
  },
  sectionHeadingLabel: {
    fontFamily: FONT_FAMILIES.heading,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.8,
    includeFontPadding: false,
    color: COLORS.textMuted,
  },
  primaryButton: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 16,
    lineHeight: 21,
    includeFontPadding: false,
    color: COLORS.black,
  },

  // --- Adobe Clean Regular ---
  sectionLabel: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.5,
    includeFontPadding: false,
    color: COLORS.textMuted,
  },
  bodyLarge: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 16,
    lineHeight: 23,
    includeFontPadding: false,
    color: COLORS.black,
  },
  body: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 15,
    lineHeight: 22,
    includeFontPadding: false,
    color: COLORS.black,
  },
  label: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
    color: COLORS.black,
  },
  caption: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 12,
    lineHeight: 17,
    includeFontPadding: false,
    color: COLORS.textSecondary,
  },
  button: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 16,
    lineHeight: 21,
    includeFontPadding: false,
    color: COLORS.black,
  },
} as const;
