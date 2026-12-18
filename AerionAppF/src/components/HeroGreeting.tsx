import React, {useEffect, useState} from 'react';
import {
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {COLORS, SPACING, TYPOGRAPHY} from '../theme/theme';
import {formatGreeting, getAdaptiveGreetingSize} from '../utils/greeting';

export interface HeroGreetingProps {
  firstName: string;
  horizontalPadding?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Crisp single-line hero greeting ("Good [Morning/Afternoon/Evening/Night], [Name]!")
 * using AmazonEmber-Bold with adaptive sizing so short and long names fit cleanly on one line.
 */
export function HeroGreeting({
  firstName,
  horizontalPadding = SPACING.xl * 2,
  style,
  testID,
}: HeroGreetingProps) {
  const {width} = useWindowDimensions();
  const [greetingText, setGreetingText] = useState(() =>
    formatGreeting(firstName),
  );

  useEffect(() => {
    const syncClock = () => {
      setGreetingText(formatGreeting(firstName));
    };
    syncClock();
    const timer = setInterval(syncClock, 60000);
    return () => clearInterval(timer);
  }, [firstName]);

  const availableWidth = Math.max(200, width - horizontalPadding);
  const fittedSize = getAdaptiveGreetingSize(
    greetingText,
    availableWidth,
    34,
    18,
  );

  return (
    <View style={style}>
      <Text
        style={[
          styles.greetingText,
          {
            fontSize: fittedSize,
            lineHeight: Math.round(fittedSize * 1.15),
          },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.55}
        testID={testID}>
        {greetingText}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  greetingText: {
    ...TYPOGRAPHY.heroDisplay,
    letterSpacing: -0.7,
    color: COLORS.black,
  },
});
