import React from 'react';
import Svg, {Circle, Line, Path, Rect} from 'react-native-svg';
import {COLORS} from '../theme/theme';

export interface ChatbotIconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
  /**
   * 'tab' — matches bottom dock icons in Aerion's blue theme.
   * 'avatar' — circular Aerion light-blue badge with white robot face (Rufus chat avatar).
   */
  variant?: 'tab' | 'avatar';
}

/**
 * Custom Aerion Chatbot robot emblem (rounded robot head inside a chat bubble
 * with antenna & side ear cups), rendered in Aerion's Soft Air Blue (#A8CFF0) theme.
 */
export function ChatbotIcon({
  size = 20,
  color = COLORS.black,
  strokeWidth = 1.85,
  variant = 'tab',
}: ChatbotIconProps) {
  if (variant === 'avatar') {
    return (
      <Svg width={size} height={size} viewBox="0 0 40 40" fill="none">
        <Circle cx="20" cy="20" r="20" fill={COLORS.primaryAccent} />
        {/* Antenna */}
        <Line
          x1="20"
          y1="8.5"
          x2="20"
          y2="12.5"
          stroke={COLORS.white}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <Circle cx="20" cy="7.5" r="2" fill={COLORS.white} />
        {/* Side ear cups */}
        <Rect x="7.5" y="17.5" width="3.8" height="7.5" rx="1.9" fill={COLORS.white} />
        <Rect x="28.7" y="17.5" width="3.8" height="7.5" rx="1.9" fill={COLORS.white} />
        {/* Chat-bubble outer robot head */}
        <Path
          d="M16 12.2H24C27.5 12.2 29.8 14.5 29.8 18V22.4C29.8 25.9 27.5 28.2 24 28.2H21.2L17.2 31.6V28.2H16C12.5 28.2 10.2 25.9 10.2 22.4V18C10.2 14.5 12.5 12.2 16 12.2Z"
          fill={COLORS.white}
        />
        {/* Inner face visor */}
        <Rect
          x="13.2"
          y="15.2"
          width="13.6"
          height="10"
          rx="4"
          fill={COLORS.primaryAccent}
        />
        {/* Eyes */}
        <Rect x="16.4" y="18.1" width="2.5" height="3.2" rx="1.2" fill={COLORS.white} />
        <Rect x="21.1" y="18.1" width="2.5" height="3.2" rx="1.2" fill={COLORS.white} />
        {/* Smile */}
        <Path
          d="M18 22.5C18.6 23.6 21.4 23.6 22 22.5"
          stroke={COLORS.white}
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Soft blue circular backing echoing the blue theme of the dock */}
      <Circle
        cx="12"
        cy="12"
        r="11"
        fill={color === COLORS.black ? COLORS.white : COLORS.tonalBlue}
        fillOpacity={color === COLORS.black ? 0.35 : 0.95}
      />
      {/* Antenna */}
      <Line
        x1="12"
        y1="4.4"
        x2="12"
        y2="6.9"
        stroke={color}
        strokeWidth={strokeWidth * 0.9}
        strokeLinecap="round"
      />
      <Circle cx="12" cy="3.8" r="1.1" fill={color} />
      {/* Side ear cups */}
      <Path
        d="M5.1 10.6V13.4M18.9 10.6V13.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      {/* Chat-bubble head */}
      <Path
        d="M9.4 7.1H14.6C16.6 7.1 18 8.5 18 10.5V13.4C18 15.4 16.6 16.8 14.6 16.8H12.9L10.2 19.2V16.8H9.4C7.4 16.8 6 15.4 6 13.4V10.5C6 8.5 7.4 7.1 9.4 7.1Z"
        stroke={color}
        strokeWidth={strokeWidth * 0.9}
        strokeLinejoin="round"
        fill={COLORS.primaryAccent}
        fillOpacity={color === COLORS.black ? 0.25 : 0.3}
      />
      {/* Eyes */}
      <Circle cx="10.1" cy="11.3" r="0.95" fill={color} />
      <Circle cx="13.9" cy="11.3" r="0.95" fill={color} />
      {/* Smile */}
      <Path
        d="M10.4 13.9C10.9 14.6 13.1 14.6 13.6 13.9"
        stroke={color}
        strokeWidth={strokeWidth * 0.78}
        strokeLinecap="round"
      />
    </Svg>
  );
}
