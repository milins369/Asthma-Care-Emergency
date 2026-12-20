import React from 'react';
import {
  Image,
  StyleSheet,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {COLORS} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';

const LOGO_ASSET = require('../../assets/logo.png');

export interface AppLogoProps {
  size?: number;
  borderColor?: string;
  borderWidth?: number;
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  testID?: string;
}

/**
 * Reusable circular brand frame pointing to local placeholder asset `assets/logo.png`.
 */
export function AppLogo({
  size = 88,
  borderColor,
  borderWidth = 1.5,
  backgroundColor,
  style,
  imageStyle,
  testID = 'app-logo',
}: AppLogoProps) {
  const {isDark} = useTheme();
  const resolvedBorderColor =
    borderColor ?? (isDark ? 'rgba(155, 194, 229, 0.30)' : COLORS.neutral);
  const resolvedBackgroundColor =
    backgroundColor ?? (isDark ? '#1C1F24' : COLORS.black);
  return (
    <View
      testID={testID}
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: resolvedBorderColor,
          borderWidth,
          backgroundColor: resolvedBackgroundColor,
        },
        style,
      ]}>
      <Image
        source={LOGO_ASSET}
        fadeDuration={0}
        style={[
          styles.image,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
          imageStyle,
        ]}
        resizeMode="cover"
        accessibilityLabel="Aerion Logo"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
