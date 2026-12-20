import React, {useMemo} from 'react';
import {
  Image,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import {FONT_FAMILIES, TYPOGRAPHY} from '../theme/theme';

const WORDMARK_DARK = require('../../assets/aerion_wordmark_dark.png');
const WORDMARK_WHITE = require('../../assets/aerion_wordmark_white.png');
const WORDMARK_ASPECT = 859 / 218;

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

export function ThickEmberText({
  text,
  size = 23,
  lineHeight,
  color,
  adjustsFontSizeToFit = false,
  baseStyle = TYPOGRAPHY.topicTitle,
  containerStyle,
  textStyle,
  testID,
}: ThickEmberTextProps) {
  const {colors} = useTheme();
  const resolvedColor = color ?? colors.textPrimary;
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
            color: resolvedColor,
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

export function BrandWordmark({
  size,
  inline = false,
  color,
  containerStyle,
  testID,
}: BrandWordmarkProps) {
  const {isDark} = useTheme();
  const resolvedHeight = Math.round((size ?? (inline ? 26 : 42)) * 0.86);
  const resolvedWidth = Math.round(resolvedHeight * WORDMARK_ASPECT);
  const forceWhite =
    typeof color === 'string' &&
    (color.toLowerCase() === '#fff' ||
      color.toLowerCase() === '#ffffff' ||
      color.toLowerCase() === '#e6e8eb');
  const useWhite = forceWhite || (isDark && !color);

  return useMemo(
    () => (
      <View style={[styles.wordmarkWrap, containerStyle]} testID={testID}>
        <Image
          source={useWhite ? WORDMARK_WHITE : WORDMARK_DARK}
          resizeMode="contain"
          fadeDuration={0}
          accessibilityRole="header"
          accessibilityLabel="Aerion"
          style={{
            width: resolvedWidth,
            height: resolvedHeight,
            tintColor: useWhite && isDark ? '#E6E8EB' : undefined,
          }}
        />
      </View>
    ),
    [containerStyle, isDark, resolvedHeight, resolvedWidth, testID, useWhite],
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
