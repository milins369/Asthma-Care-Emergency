import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {COLORS, TYPOGRAPHY} from '../theme/theme';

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
 * Reusable AmazonEmber-Bold text component with sub-pixel multi-directional stroke
 * reinforcement for crisp, thick editorial headings without blur.
 */
export function ThickEmberText({
  text,
  size = 23,
  lineHeight,
  strokeWeight = 0.45,
  color = COLORS.black,
  adjustsFontSizeToFit = false,
  baseStyle = TYPOGRAPHY.topicTitle,
  containerStyle,
  textStyle,
  testID,
}: ThickEmberTextProps) {
  const resolvedLineHeight = lineHeight ?? Math.round(size * 1.18);

  const glyphStyle: StyleProp<TextStyle> = [
    baseStyle,
    {
      fontSize: size,
      lineHeight: resolvedLineHeight,
      color,
    },
    textStyle,
  ];

  const strokeOffsets = [
    {x: -strokeWeight, y: 0},
    {x: strokeWeight, y: 0},
    {x: 0, y: -strokeWeight * 0.72},
    {x: 0, y: strokeWeight * 0.72},
    {x: -strokeWeight * 0.65, y: strokeWeight * 0.55},
    {x: strokeWeight * 0.65, y: -strokeWeight * 0.55},
  ];

  return (
    <View style={[styles.wrap, containerStyle]}>
      {strokeOffsets.map((offset, idx) => (
        <Text
          key={idx}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          numberOfLines={1}
          adjustsFontSizeToFit={adjustsFontSizeToFit}
          style={[
            glyphStyle,
            styles.strokeCopy,
            {transform: [{translateX: offset.x}, {translateY: offset.y}]},
          ]}>
          {text}
        </Text>
      ))}
      <Text
        testID={testID}
        numberOfLines={1}
        adjustsFontSizeToFit={adjustsFontSizeToFit}
        accessibilityRole="header"
        style={glyphStyle}>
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
 * Heavy-weight crisp "Aerion" wordmark built with AmazonEmber-Bold and sub-pixel
 * multi-directional stroke reinforcement.
 */
export function BrandWordmark({
  size = 44,
  lineHeight,
  inline = false,
  strokeWeight = 0.85,
  color = COLORS.black,
  adjustsFontSizeToFit = false,
  containerStyle,
  textStyle,
  testID,
}: BrandWordmarkProps) {
  const baseStyle = inline
    ? TYPOGRAPHY.brandWordmarkInline
    : TYPOGRAPHY.brandWordmark;

  return (
    <ThickEmberText
      text="Aerion"
      size={size}
      lineHeight={lineHeight ?? Math.round(size * 1.14)}
      strokeWeight={strokeWeight}
      color={color}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      baseStyle={baseStyle}
      containerStyle={[styles.wordmarkWrap, containerStyle]}
      textStyle={textStyle}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignSelf: 'flex-start',
  },
  wordmarkWrap: {
    alignSelf: 'center',
  },
  strokeCopy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
