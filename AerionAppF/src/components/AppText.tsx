import React from 'react';
import {Text, type TextProps} from 'react-native';
import {TYPOGRAPHY} from '../theme/theme';
import {BrandWordmark} from './BrandWordmark';

export function BrandTitle({testID}: TextProps) {
  return <BrandWordmark testID={testID} />;
}

export function ScreenHeader({style, ...rest}: TextProps) {
  return <Text {...rest} style={[TYPOGRAPHY.screenHeader, style]} />;
}

export function HeroHeading({style, ...rest}: TextProps) {
  return <Text {...rest} style={[TYPOGRAPHY.heroTitle, style]} />;
}

export function SectionTitle({style, ...rest}: TextProps) {
  return <Text {...rest} style={[TYPOGRAPHY.sectionTitle, style]} />;
}

export function BodyText({style, ...rest}: TextProps) {
  return <Text {...rest} style={[TYPOGRAPHY.body, style]} />;
}
