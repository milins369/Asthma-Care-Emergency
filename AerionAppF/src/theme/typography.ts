import {COLORS} from './colors';

export const FONT_FAMILIES = {
  /**
   * Amazon Ember Bold — used strictly for "Aerion", screen titles,
   * hero greetings, section headings, large AQI numbers, modal titles,
   * card titles, active pills, and primary CTA labels.
   */
  title: 'AmazonEmber-Bold',
  /**
   * Adobe Clean Regular — used for all body text, subtitles, inputs, labels,
   * placeholders, helper notes, drawer items, nav tabs, and metadata.
   */
  body: 'AdobeClean-Regular',
} as const;

export const TYPOGRAPHY = {
  // --- Amazon Ember Bold ---
  aqiHeroNumber: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 56,
    lineHeight: 62,
    letterSpacing: -1.2,
    includeFontPadding: false,
    color: COLORS.black,
  },
  heroDisplay: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.6,
    includeFontPadding: false,
    color: COLORS.black,
  },
  heroTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.5,
    includeFontPadding: false,
    color: COLORS.black,
  },
  screenHeader: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.3,
    includeFontPadding: false,
    color: COLORS.black,
  },
  brandWordmark: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -0.7,
    includeFontPadding: false,
    color: COLORS.black,
  },
  brandWordmarkInline: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.5,
    includeFontPadding: false,
    color: COLORS.black,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 19,
    lineHeight: 25,
    letterSpacing: -0.2,
    includeFontPadding: false,
    color: COLORS.black,
  },
  topicTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.35,
    includeFontPadding: false,
    color: COLORS.black,
  },
  cardTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 17,
    lineHeight: 23,
    includeFontPadding: false,
    color: COLORS.black,
  },
  sectionHeadingLabel: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.9,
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
