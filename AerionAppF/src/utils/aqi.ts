import {AQI_COLORS, type AqiPalette} from '../theme/colors';
import type {AqiAdvisory} from '../types/models';

export function getAqiAdvisory(
  rawAqi: number,
  palette: AqiPalette = AQI_COLORS,
): AqiAdvisory {
  const aqi = Math.max(0, Math.round(rawAqi));

  if (aqi <= 50) {
    return {
      category: 'Good',
      rangeLabel: '0–50',
      message: 'Air quality is good. No mask needed outdoors.',
      backgroundColor: palette.goodSurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: palette.goodText,
      badgeBackground: palette.goodBadge,
      badgeTextColor: palette.goodBadgeText,
      accentStripColor: palette.goodSegment,
      scoreColor: palette.goodScore,
      glowColor: palette.goodGlow,
    };
  }

  if (aqi <= 100) {
    return {
      category: 'Moderate',
      rangeLabel: '51–100',
      message: 'Usually Okay. Wear a mask if you notice symptoms.',
      backgroundColor: palette.moderateSurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: palette.moderateText,
      badgeBackground: palette.moderateBadge,
      badgeTextColor: palette.moderateBadgeText,
      accentStripColor: palette.moderateSegment,
      scoreColor: palette.moderateScore,
      glowColor: palette.moderateGlow,
    };
  }

  if (aqi <= 150) {
    return {
      category: 'Unhealthy for sensitive groups',
      rangeLabel: '101–150',
      message:
        'Limit prolonged outdoor activity. Consider a well-fitting mask if you must be outside.',
      backgroundColor: palette.sensitiveSurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: palette.sensitiveText,
      badgeBackground: palette.sensitiveBadge,
      badgeTextColor: palette.sensitiveBadgeText,
      accentStripColor: palette.sensitiveSegment,
      scoreColor: palette.sensitiveScore,
      glowColor: palette.sensitiveGlow,
    };
  }

  if (aqi <= 200) {
    return {
      category: 'Unhealthy',
      rangeLabel: '151–200',
      message:
        'Reduce outdoor activity; wear a well-fitting mask outside.',
      backgroundColor: palette.unhealthySurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: palette.unhealthyText,
      badgeBackground: palette.unhealthyBadge,
      badgeTextColor: palette.unhealthyBadgeText,
      accentStripColor: palette.unhealthySegment,
      scoreColor: palette.unhealthyScore,
      glowColor: palette.unhealthyGlow,
    };
  }

  if (aqi <= 300) {
    return {
      category: 'Very unhealthy',
      rangeLabel: '201–300',
      message:
        'Avoid outdoor activity when possible. If you go out, wear a well-fitting mask.',
      backgroundColor: palette.veryUnhealthySurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: palette.veryUnhealthyText,
      badgeBackground: palette.veryUnhealthyBadge,
      badgeTextColor: palette.veryUnhealthyBadgeText,
      accentStripColor: palette.veryUnhealthySegment,
      scoreColor: palette.veryUnhealthyScore,
      glowColor: palette.veryUnhealthyGlow,
    };
  }

  return {
    category: 'Hazardous',
    rangeLabel: '301+',
    message: 'Stay indoors with windows closed. Avoid outdoor activity.',
    backgroundColor: palette.hazardousSurface,
    borderColor: 'transparent',
    borderWidth: 0,
    textColor: palette.hazardousText,
    badgeBackground: palette.hazardousBadge,
    badgeTextColor: palette.hazardousBadgeText,
    accentStripColor: palette.hazardousSegment,
    scoreColor: palette.hazardousScore,
    glowColor: palette.hazardousGlow,
  };
}
