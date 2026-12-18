import {AQI_COLORS} from '../theme/theme';
import type {AqiAdvisory} from '../types/models';

export function getAqiAdvisory(rawAqi: number): AqiAdvisory {
  const aqi = Math.max(0, Math.round(rawAqi));

  if (aqi <= 50) {
    return {
      category: 'Good',
      rangeLabel: '0–50',
      message: 'Air quality is good. No mask needed outdoors.',
      backgroundColor: AQI_COLORS.goodSurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: AQI_COLORS.goodText,
      badgeBackground: AQI_COLORS.goodBadge,
      badgeTextColor: AQI_COLORS.goodBadgeText,
      accentStripColor: AQI_COLORS.goodSegment,
      scoreColor: AQI_COLORS.goodScore,
      glowColor: AQI_COLORS.goodGlow,
    };
  }

  if (aqi <= 100) {
    return {
      category: 'Moderate',
      rangeLabel: '51–100',
      message: 'Usually Okay. Wear a mask if you notice symptoms.',
      backgroundColor: AQI_COLORS.moderateSurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: AQI_COLORS.moderateText,
      badgeBackground: AQI_COLORS.moderateBadge,
      badgeTextColor: AQI_COLORS.moderateBadgeText,
      accentStripColor: AQI_COLORS.moderateSegment,
      scoreColor: AQI_COLORS.moderateScore,
      glowColor: AQI_COLORS.moderateGlow,
    };
  }

  if (aqi <= 150) {
    return {
      category: 'Unhealthy for sensitive groups',
      rangeLabel: '101–150',
      message:
        'Limit prolonged outdoor activity. Consider a well-fitting mask if you must be outside.',
      backgroundColor: AQI_COLORS.sensitiveSurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: AQI_COLORS.sensitiveText,
      badgeBackground: AQI_COLORS.sensitiveBadge,
      badgeTextColor: AQI_COLORS.sensitiveBadgeText,
      accentStripColor: AQI_COLORS.sensitiveSegment,
      scoreColor: AQI_COLORS.sensitiveScore,
      glowColor: AQI_COLORS.sensitiveGlow,
    };
  }

  if (aqi <= 200) {
    return {
      category: 'Unhealthy',
      rangeLabel: '151–200',
      message:
        'Reduce outdoor activity; wear a well-fitting mask outside.',
      backgroundColor: AQI_COLORS.unhealthySurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: AQI_COLORS.unhealthyText,
      badgeBackground: AQI_COLORS.unhealthyBadge,
      badgeTextColor: AQI_COLORS.unhealthyBadgeText,
      accentStripColor: AQI_COLORS.unhealthySegment,
      scoreColor: AQI_COLORS.unhealthyScore,
      glowColor: AQI_COLORS.unhealthyGlow,
    };
  }

  if (aqi <= 300) {
    return {
      category: 'Very unhealthy',
      rangeLabel: '201–300',
      message:
        'Avoid outdoor activity when possible. If you go out, wear a well-fitting mask.',
      backgroundColor: AQI_COLORS.veryUnhealthySurface,
      borderColor: 'transparent',
      borderWidth: 0,
      textColor: AQI_COLORS.veryUnhealthyText,
      badgeBackground: AQI_COLORS.veryUnhealthyBadge,
      badgeTextColor: AQI_COLORS.veryUnhealthyBadgeText,
      accentStripColor: AQI_COLORS.veryUnhealthySegment,
      scoreColor: AQI_COLORS.veryUnhealthyScore,
      glowColor: AQI_COLORS.veryUnhealthyGlow,
    };
  }

  return {
    category: 'Hazardous',
    rangeLabel: '301+',
    message: 'Stay indoors with windows closed. Avoid outdoor activity.',
    backgroundColor: AQI_COLORS.hazardousSurface,
    borderColor: 'transparent',
    borderWidth: 0,
    textColor: AQI_COLORS.hazardousText,
    badgeBackground: AQI_COLORS.hazardousBadge,
    badgeTextColor: AQI_COLORS.hazardousBadgeText,
    accentStripColor: AQI_COLORS.hazardousSegment,
    scoreColor: AQI_COLORS.hazardousScore,
    glowColor: AQI_COLORS.hazardousGlow,
  };
}
