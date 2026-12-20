import {Clock, RefreshCw, ShieldAlert, Wind} from 'lucide-react-native';
import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Linking, StyleSheet, Text, View} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {useTheme} from '../theme/ThemeContext';
import type {AqiPalette, ThemeColors} from '../theme/colors';
import {
  FONT_FAMILIES,
  MOTION,
  RADII,
  SPACING,
  TYPOGRAPHY,
  fluidLayout,
  smoothFadeIn,
  useReducedMotion,
} from '../theme/theme';
import {getAqiAdvisory} from '../utils/aqi';
import type {AqiAttribution, AqiCategory, AqiReading} from '../types/models';
import {AmbientSurface} from './AmbientSurface';
import {AnimatedPressable} from './AnimatedPressable';
import {PopBadge, ShimmerBar, shimmerStyles} from './MotionPrimitives';

export interface AqiAdvisoryCardProps {
  reading: AqiReading | null;
  loading?: boolean;
  labelPrefix?: string;
  heroMode?: boolean;
  showAttribution?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function mergeAqiAttributions(
  readings: Array<AqiReading | null | undefined>,
): AqiAttribution[] {
  const seen = new Set<string>();
  const merged: AqiAttribution[] = [];
  for (const reading of readings) {
    for (const attr of reading?.attributions ?? []) {
      const key = attr.name.trim().toLowerCase();
      if (!key || seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push(attr);
    }
  }
  return merged;
}

export function AqiAttributionFooter({
  attributions,
}: {
  attributions: AqiAttribution[];
}) {
  const {colors, aqiColors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, aqiColors, isDark),
    [colors, aqiColors, isDark],
  );
  if (!attributions || attributions.length === 0) {
    return null;
  }
  return (
    <View style={styles.attributionWrap} testID="aqi-attributions">
      <Text style={styles.attributionLabel}>Source: </Text>
      {attributions.map((attr, idx) => (
        <Text key={`${attr.name}-${idx}`} style={styles.attributionItem}>
          {idx > 0 ? ' · ' : ''}
          <Text
            style={attr.url ? styles.attributionLink : undefined}
            onPress={() => {
              if (
                attr.url &&
                (attr.url.startsWith('https://') ||
                  attr.url.startsWith('http://'))
              ) {
                Linking.openURL(attr.url).catch(() => {});
              }
            }}>
            {attr.name}
          </Text>
        </Text>
      ))}
    </View>
  );
}

function buildSpectrumSegments(aqiColors: AqiPalette): Array<{category: AqiCategory; color: string}> {
  return [
    {category: 'Good', color: aqiColors.goodSegment},
    {category: 'Moderate', color: aqiColors.moderateSegment},
    {
      category: 'Unhealthy for sensitive groups',
      color: aqiColors.sensitiveSegment,
    },
    {category: 'Unhealthy', color: aqiColors.unhealthySegment},
    {category: 'Very unhealthy', color: aqiColors.veryUnhealthySegment},
    {category: 'Hazardous', color: aqiColors.hazardousSegment},
  ];
}

/**
 * Ambient Green-to-Red AQI hero surface:
 * - Score + spectrum + open category status inside the ambient card (no boxed pill badge)
 * - Clean mask/health advisory line placed outside directly underneath the card
 */
function formatReadableTimestamp(isoOrText?: string): string {
  if (!isoOrText) {
    return '';
  }
  const parsed = Date.parse(isoOrText);
  if (!Number.isFinite(parsed)) {
    return isoOrText;
  }
  try {
    return new Date(parsed).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoOrText;
  }
}

function formatPollutantName(code?: string): string {
  switch ((code || '').toLowerCase()) {
    case 'pm25':
      return 'PM2.5';
    case 'pm10':
      return 'PM10';
    case 'o3':
      return 'Ozone (O₃)';
    case 'no2':
      return 'NO₂';
    case 'so2':
      return 'SO₂';
    case 'co':
      return 'CO';
    default:
      return code ? code.toUpperCase() : '';
  }
}

function formatForecastDayLabel(isoDay: string): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  if (isoDay === todayIso) {
    return 'Today';
  }
  const parts = isoDay.split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) {
    return isoDay;
  }
  const dateObj = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  try {
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      timeZone: 'UTC',
    });
  } catch {
    return isoDay;
  }
}

export function AqiAdvisoryCard({
  reading,
  loading = false,
  labelPrefix = 'AQI',
  heroMode = true,
  showAttribution = false,
  errorMessage = null,
  onRetry,
}: AqiAdvisoryCardProps) {
  const {colors, aqiColors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, aqiColors, isDark),
    [colors, aqiColors, isDark],
  );
  const SPECTRUM_SEGMENTS = React.useMemo(
    () => buildSpectrumSegments(aqiColors),
    [aqiColors],
  );
  const reduceMotion = useReducedMotion();
  const [displayedAqi, setDisplayedAqi] = useState(reading?.aqi ?? 0);
  const previousAqiRef = useRef(reading?.aqi ?? 0);

  const glowScale = useSharedValue(1);
  const scorePop = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(glowScale);
      glowScale.value = 1;
      return;
    }
    glowScale.value = withRepeat(
      withSequence(
        withTiming(1.018, {duration: 1900, easing: Easing.inOut(Easing.sin)}),
        withTiming(1, {duration: 1900, easing: Easing.inOut(Easing.sin)}),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(glowScale);
  }, [glowScale, reduceMotion]);

  useEffect(() => {
    if (!reading) {
      return;
    }

    const startVal = previousAqiRef.current;
    const endVal = reading.aqi;
    previousAqiRef.current = endVal;

    if (reduceMotion) {
      scorePop.value = 1;
      setDisplayedAqi(endVal);
      return;
    }

    scorePop.value = 0.88;
    scorePop.value = withSpring(1, MOTION.snappySpring);

    if (startVal === endVal) {
      setDisplayedAqi(endVal);
      return;
    }

    const duration = 520;
    const startTime = Date.now();
    let frameId: ReturnType<typeof setTimeout>;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedAqi(Math.round(startVal + (endVal - startVal) * eased));
      if (progress < 1) {
        frameId = setTimeout(tick, 16);
      }
    };

    tick();
    return () => clearTimeout(frameId);
  }, [reading, scorePop, reduceMotion]);

  const breathingStyle = useAnimatedStyle(() => ({
    transform: [{scale: glowScale.value}],
  }));

  const scorePopStyle = useAnimatedStyle(() => ({
    transform: [{scale: scorePop.value}],
  }));

  if (loading && !reading) {
    return (
      <Animated.View
        entering={smoothFadeIn}
        style={shimmerStyles.cardSkeleton}
        testID="aqi-loading-skeleton">
        <View style={shimmerStyles.rowBetween}>
          <ShimmerBar
            width="32%"
            height={12}
            tintColor={colors.tonalBlueStrong}
          />
          <ShimmerBar width="22%" height={12} delayMs={120} />
        </View>
        <ShimmerBar
          width="42%"
          height={44}
          borderRadius={RADII.lg}
          tintColor={colors.tonalBlueStrong}
          delayMs={80}
        />
        <ShimmerBar width="100%" height={8} delayMs={160} />
        <View style={styles.loadingRowCompact}>
          <ActivityIndicator size="small" color={colors.textPrimary} />
          <Text style={styles.loadingText}>Reading live air quality...</Text>
        </View>
      </Animated.View>
    );
  }

  if (!reading) {
    return (
      <Animated.View
        entering={smoothFadeIn}
        style={styles.emptyWrap}
        testID="aqi-unavailable-state">
        <View style={styles.emptyHeaderRow}>
          <PopBadge activeKey={errorMessage ?? 'empty'}>
            <ShieldAlert size={18} color={colors.textSecondary} />
          </PopBadge>
          <Text style={styles.loadingText}>
            {errorMessage || 'Select a city to view AQI and mask guidance.'}
          </Text>
        </View>
        {onRetry ? (
          <AnimatedPressable
            onPress={onRetry}
            scaleTo={0.94}
            style={styles.retryPill}
            testID="aqi-retry-btn">
            <RefreshCw size={13} color={colors.textPrimary} />
            <Text style={styles.retryText}>Retry</Text>
          </AnimatedPressable>
        ) : null}
      </Animated.View>
    );
  }

  const advisory = getAqiAdvisory(reading.aqi, aqiColors);
  const isHazardous = advisory.category === 'Hazardous';
  const insidePrimaryTextColor = isHazardous
    ? aqiColors.hazardousText
    : advisory.textColor;
  const displayTimestamp = formatReadableTimestamp(
    reading.observedAt ?? reading.updatedAt,
  );
  const isFromServer =
    reading.freshness === 'live' || reading.freshness === 'stale';
  const freshnessLabel =
    reading.freshness === 'live' && reading.source === 'live'
      ? 'Live'
      : 'Delayed (Not Live)';
  const attributions = reading.attributions ?? [];
  const mainPollutantLabel = isFromServer
    ? formatPollutantName(reading.dominantPollutant)
    : '';

  const pollutantMetrics: Array<{label: string; value: string}> = isFromServer
    ? [
        typeof reading.pm25 === 'number'
          ? {label: 'PM2.5', value: `${reading.pm25}`}
          : null,
        typeof reading.pm10 === 'number'
          ? {label: 'PM10', value: `${reading.pm10}`}
          : null,
        typeof reading.o3 === 'number'
          ? {label: 'O₃', value: `${reading.o3}`}
          : null,
        typeof reading.no2 === 'number'
          ? {label: 'NO₂', value: `${reading.no2}`}
          : null,
        typeof reading.so2 === 'number'
          ? {label: 'SO₂', value: `${reading.so2}`}
          : null,
      ].filter((item): item is {label: string; value: string} => item !== null)
    : [];
  const weatherMetrics: Array<{label: string; value: string}> = isFromServer
    ? [
        typeof reading.temperatureC === 'number'
          ? {label: 'Temp', value: `${Math.round(reading.temperatureC)}°C`}
          : null,
        typeof reading.humidityPct === 'number'
          ? {label: 'Humidity', value: `${Math.round(reading.humidityPct)}%`}
          : null,
      ].filter((item): item is {label: string; value: string} => item !== null)
    : [];
  const forecastDays =
    isFromServer && Array.isArray(reading.forecast) ? reading.forecast : [];

  return (
    <Animated.View
      entering={smoothFadeIn}
      layout={fluidLayout}
      style={styles.container}>
      <Animated.View style={breathingStyle}>
        <AmbientSurface
          backgroundColor={advisory.backgroundColor}
          glowColor={advisory.glowColor}
          borderRadius={RADII.squircle}
          style={styles.ambientPanel}>
          <View style={styles.topRow}>
            <Text style={[styles.aqiPrefix, isHazardous && styles.lightText]}>
              {labelPrefix}
            </Text>
            {mainPollutantLabel ? (
              <View style={styles.pmRow}>
                <Wind
                  size={14}
                  color={
                    isHazardous
                      ? 'rgba(245, 230, 231, 0.85)'
                      : colors.textSecondary
                  }
                />
                <Text
                  style={[styles.pmText, isHazardous && styles.lightMutedText]}>
                  Main: {mainPollutantLabel}
                </Text>
              </View>
            ) : (
              <Wind
                size={15}
                color={
                  isHazardous
                    ? 'rgba(245, 230, 231, 0.85)'
                    : colors.textSecondary
                }
              />
            )}
          </View>

          <Animated.View style={[styles.scoreRow, scorePopStyle]}>
            <Text
              style={[
                heroMode ? styles.heroScoreNumber : styles.compactScoreNumber,
                {color: advisory.scoreColor},
              ]}
              testID="aqi-score-value">
              {displayedAqi}
            </Text>
          </Animated.View>

          {/* Green -> Red 6-segment spectrum bar */}
          <View style={styles.spectrumRow} testID="aqi-spectrum-bar">
            {SPECTRUM_SEGMENTS.map(seg => {
              const isCurrent = seg.category === advisory.category;
              return (
                <View
                  key={seg.category}
                  style={[
                    styles.spectrumSegment,
                    {backgroundColor: seg.color},
                    isCurrent ? styles.spectrumActive : styles.spectrumIdle,
                  ]}
                />
              );
            })}
          </View>

          {/* Category status line directly inside card (no boxed pill) */}
          <Text
            style={[styles.categoryLine, {color: insidePrimaryTextColor}]}
            testID="aqi-category-line">
            {advisory.category} • {advisory.rangeLabel}
          </Text>

          {pollutantMetrics.length > 0 || weatherMetrics.length > 0 ? (
            <View
              style={[
                styles.metricsSurface,
                isHazardous && styles.metricsSurfaceHazardous,
              ]}
              testID="aqi-asthma-metrics">
              {pollutantMetrics.length > 0 ? (
                <View style={styles.metricEqualRow}>
                  {pollutantMetrics.map((metric, idx) => (
                    <React.Fragment key={metric.label}>
                      {idx > 0 ? (
                        <View
                          style={[
                            styles.metricDividerVertical,
                            isHazardous && styles.metricDividerHazardous,
                          ]}
                        />
                      ) : null}
                      <View style={styles.metricCell}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.metricLabel,
                            isHazardous && styles.lightMutedText,
                          ]}>
                          {metric.label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                          style={[
                            styles.metricValue,
                            isHazardous && styles.lightText,
                          ]}>
                          {metric.value}
                        </Text>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              ) : null}

              {pollutantMetrics.length > 0 && weatherMetrics.length > 0 ? (
                <View
                  style={[
                    styles.metricDividerHorizontal,
                    isHazardous && styles.metricDividerHazardous,
                  ]}
                />
              ) : null}

              {weatherMetrics.length > 0 ? (
                <View style={styles.metricEqualRow}>
                  {weatherMetrics.map((metric, idx) => (
                    <React.Fragment key={metric.label}>
                      {idx > 0 ? (
                        <View
                          style={[
                            styles.metricDividerVertical,
                            isHazardous && styles.metricDividerHazardous,
                          ]}
                        />
                      ) : null}
                      <View style={styles.metricCell}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.metricLabel,
                            isHazardous && styles.lightMutedText,
                          ]}>
                          {metric.label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          style={[
                            styles.metricValue,
                            isHazardous && styles.lightText,
                          ]}>
                          {metric.value}
                        </Text>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {reading.stationName || displayTimestamp ? (
            <View style={styles.metaRow}>
              <Clock
                size={12}
                color={
                  isHazardous
                    ? 'rgba(245, 230, 231, 0.82)'
                    : colors.textSecondary
                }
              />
              <Text
                style={[styles.metaText, isHazardous && styles.lightMutedText]}
                numberOfLines={2}
                testID="aqi-station-time">
                {[reading.stationName || '', displayTimestamp, freshnessLabel]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            </View>
          ) : null}
        </AmbientSurface>
      </Animated.View>

      {/* Dynamic advisory message placed cleanly outside below the AQI card */}
      <View testID="aqi-advisory-box" style={styles.externalAdvisoryWrap}>
        <View
          style={[
            styles.externalAccentBar,
            {backgroundColor: advisory.badgeBackground},
          ]}
        />
        <Text style={styles.externalAdvisoryMessage}>{advisory.message}</Text>
      </View>

      {forecastDays.length > 0 ? (
        <View style={styles.forecastRow} testID="aqi-forecast-strip">
          <Text style={styles.forecastLabel}>
            {formatPollutantName(forecastDays[0].pollutant)} Outlook:{' '}
          </Text>
          <Text style={styles.forecastValues}>
            {forecastDays
              .map(d => `${formatForecastDayLabel(d.day)} ${d.avg}`)
              .join(' · ')}
          </Text>
        </View>
      ) : null}

      {reading.sourceNotice ? (
        <Text style={styles.sourceNoticeText} testID="aqi-source-notice">
          {reading.sourceNotice}
        </Text>
      ) : null}

      {showAttribution && attributions.length > 0 ? (
        <AqiAttributionFooter attributions={attributions} />
      ) : null}
    </Animated.View>
  );
}

const createStyles = (colors: ThemeColors, aqiColors: AqiPalette, isDark: boolean) => StyleSheet.create({
  container: {
    marginTop: SPACING.sm,
  },
  loadingRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingTop: 4,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
  },
  loadingText: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
  },
  ambientPanel: {
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.xl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  aqiPrefix: {
    ...TYPOGRAPHY.sectionHeadingLabel,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  pmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pmText: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: SPACING.md,
  },
  heroScoreNumber: {
    ...TYPOGRAPHY.aqiHeroNumber,
  },
  compactScoreNumber: {
    ...TYPOGRAPHY.heroDisplay,
  },
  lightText: {
    color: aqiColors.hazardousText,
  },
  lightMutedText: {
    color: 'rgba(245, 230, 231, 0.84)',
  },
  spectrumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: SPACING.md + 2,
  },
  spectrumSegment: {
    flex: 1,
    borderRadius: RADII.full,
  },
  spectrumActive: {
    height: 8,
    opacity: 1,
  },
  spectrumIdle: {
    height: 4,
    opacity: 0.35,
  },
  categoryLine: {
    ...TYPOGRAPHY.sectionTitle,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 19,
    lineHeight: 25,
  },
  sourceNoticeText: {
    ...TYPOGRAPHY.caption,
    fontSize: 10.5,
    lineHeight: 14,
    color: colors.textMuted,
    marginTop: 5,
    paddingHorizontal: 4,
  },
  externalAdvisoryWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.md,
    marginTop: SPACING.md + 2,
    paddingHorizontal: 4,
  },
  externalAccentBar: {
    width: 4,
    borderRadius: RADII.full,
  },
  externalAdvisoryMessage: {
    ...TYPOGRAPHY.bodyLarge,
    flex: 1,
    fontSize: 16,
    lineHeight: 23,
    color: colors.textPrimary,
  },
  emptyWrap: {
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.lg,
    backgroundColor: isDark ? colors.surface1 : colors.tonalNeutral,
    gap: SPACING.sm,
  },
  emptyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  retryPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: isDark ? colors.surface2 : '#FFFFFF',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  retryText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    color: colors.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: SPACING.md,
  },
  metricsSurface: {
    marginTop: SPACING.md,
    backgroundColor: isDark
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(255, 255, 255, 0.62)',
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  metricsSurfaceHazardous: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  metricEqualRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.sm + 1,
    paddingHorizontal: 4,
    gap: 2,
  },
  metricDividerVertical: {
    width: StyleSheet.hairlineWidth,
    marginVertical: SPACING.sm,
    backgroundColor: colors.hairline,
  },
  metricDividerHorizontal: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: SPACING.md,
    backgroundColor: colors.hairline,
  },
  metricDividerHazardous: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  metricLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 11,
    lineHeight: 14,
    includeFontPadding: false,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  metricValue: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    lineHeight: 17,
    includeFontPadding: false,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  forecastRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginTop: SPACING.sm + 2,
    paddingHorizontal: 4,
  },
  forecastLabel: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: colors.textSecondary,
  },
  forecastValues: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.textPrimary,
  },
  metaText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.textSecondary,
    flex: 1,
  },
  attributionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: SPACING.md,
    paddingHorizontal: 4,
  },
  attributionLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 11,
    color: colors.textMuted,
  },
  attributionItem: {
    ...TYPOGRAPHY.caption,
    fontSize: 11,
    color: colors.textSecondary,
  },
  attributionLink: {
    textDecorationLine: 'underline',
  },
});
