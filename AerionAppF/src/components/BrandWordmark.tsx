import React from 'react';
import {
  Image,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {COLORS, FONT_FAMILIES, TYPOGRAPHY} from '../theme/theme';

const WORDMARK_DARK = require('../../assets/aerion_wordmark_dark.png');
const WORDMARK_WHITE = require('../../assets/aerion_wordmark_white.png');
const WORDMARK_ASPECT = 859 / 218; // exact extracted image aspect ratio

export interface ThickEmberTextProps {
  text: string;
  size?: number;
  lineHeight?: number;
  strokeWeight?: number;
  color?: string;
  adjustsFontSizeToFit?: boolean;
  baseStyle?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * Clean, heavy heading text matching the Aerion logo wordmark weight.
 */
export function ThickEmberText({
  text,
  size = 23,
  lineHeight,
  color = COLORS.black,
  adjustsFontSizeToFit = false,
  baseStyle = TYPOGRAPHY.topicTitle,
  containerStyle,
  textStyle,
  testID,
}: ThickEmberTextProps) {
  const resolvedLineHeight = lineHeight ?? Math.round(size * 1.18);

  return (
    <View style={[styles.wrap, containerStyle]}>
      <Text
        testID={testID}
        numberOfLines={1}
        adjustsFontSizeToFit={adjustsFontSizeToFit}
        accessibilityRole="header"
        style={[
          baseStyle,
          {
            fontFamily: FONT_FAMILIES.heading,
            fontSize: size,
            lineHeight: resolvedLineHeight,
            color,
            includeFontPadding: false,
          },
          textStyle,
        ]}>
        {text}
      </Text>
    </View>
  );
}

export interface BrandWordmarkProps {
  size?: number;
  lineHeight?: number;
  inline?: boolean;
  strokeWeight?: number;
  color?: string;
  adjustsFontSizeToFit?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * Exact extracted "Aerion" wordmark directly from the official brand logo image,
 * crisp and zero-congestion on both light and dark surfaces.
 */
export function BrandWordmark({
  size,
  inline = false,
  color = COLORS.black,
  containerStyle,
  testID,
}: BrandWordmarkProps) {
  const resolvedHeight = Math.round((size ?? (inline ? 26 : 42)) * 0.86);
  const resolvedWidth = Math.round(resolvedHeight * WORDMARK_ASPECT);
  const isLightInk =
    typeof color === 'string' &&
    (color.toLowerCase() === '#fff' || color.toLowerCase() === '#ffffff');

  return (
    <View style={[styles.wordmarkWrap, containerStyle]} testID={testID}>
      <Image
        source={isLightInk ? WORDMARK_WHITE : WORDMARK_DARK}
        resizeMode="contain"
        fadeDuration={0}
        accessibilityRole="header"
        accessibilityLabel="Aerion"
        style={{
          width: resolvedWidth,
          height: resolvedHeight,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'flex-start',
  },
  wordmarkWrap: {
    alignSelf: 'center',
    justifyContent: 'center',
  },
});
