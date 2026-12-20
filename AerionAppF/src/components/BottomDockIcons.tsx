import React from 'react';
import Svg, {Circle, G, Path, Rect} from 'react-native-svg';
import {COLORS} from '../theme/theme';

export interface DockIconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/**
 * Transparent fine-line Medicine / First-Aid Kit icon (Medications tab).
 * Uses `fill="none"` so the frosted glass taskbar shines behind cleanly.
 */
export function MedicineKitDockIcon({
  size = 28,
  color = COLORS.black,
  strokeWidth = 1.4,
}: DockIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      testID="dock-icon-medicine-kit">
      <G transform="translate(1.16 1.07) scale(0.927)">
      <Path
        d="M11.2 9.8V6.4C11.2 5.3 12 4.6 13.1 4.6H18.9C20 4.6 20.8 5.3 20.8 6.4V9.8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M13.6 9.8V7.2C13.6 6.95 13.8 6.75 14.05 6.75H17.95C18.2 6.75 18.4 6.95 18.4 7.2V9.8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x="3.6"
        y="9.8"
        width="24.8"
        height="17.8"
        rx="4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle
        cx="16"
        cy="18.7"
        r="6.2"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M14.4 14.7H17.6V17.1H20V20.3H17.6V22.7H14.4V20.3H12V17.1H14.4Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      </G>
    </Svg>
  );
}

/**
 * Transparent fine-line Wearable Smartwatch with Heart & ECG waveform (Vitals tab).
 */
export function SmartwatchVitalsDockIcon({
  size = 28,
  color = COLORS.black,
  strokeWidth = 1.4,
}: DockIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      testID="dock-icon-smartwatch">
      <G transform="translate(1.06 2.06) scale(0.871)">
      <Path
        d="M10.4 8.4C11.1 7 11.4 5.4 11.55 3.9C11.65 3.2 12.1 2.8 12.8 2.8H19.2C19.9 2.8 20.35 3.2 20.45 3.9C20.6 5.4 20.9 7 21.6 8.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10.4 23.6C11.1 25 11.4 26.6 11.55 28.1C11.65 28.8 12.1 29.2 12.8 29.2H19.2C19.9 29.2 20.35 28.8 20.45 28.1C20.6 26.6 20.9 25 21.6 23.6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x="7.4"
        y="8.4"
        width="17.2"
        height="15.2"
        rx="3.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x="24.6"
        y="14"
        width="2.3"
        height="4"
        rx="0.9"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M11.6 15.1C11.1 13.7 12.1 12.3 13.7 12.4C14.7 12.45 15.5 13 16 13.7C16.5 13 17.3 12.45 18.3 12.4C19.9 12.3 20.9 13.7 20.4 15.1"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M12.4 17.7L16 20.8L19.6 17.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10.4 16.3H13.1L14.2 14.1L15.6 18.7L16.9 15.1L17.8 16.3H21.6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      </G>
    </Svg>
  );
}

/**
 * Transparent fine-line Human Respiratory Breathing & Lung icon (Triggers tab).
 */
export function HumanTriggersDockIcon({
  size = 28,
  color = COLORS.black,
  strokeWidth = 1.4,
}: DockIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      testID="dock-icon-human-triggers">
      <G transform="translate(-0.04 1.17) scale(0.927)">
      <Path
        d="M20.2 3.6C25.1 3.6 27.8 6.8 27.7 11.4C27.6 13.3 26.8 14.7 27.1 16.2C28.4 18.9 29.4 22.4 29.2 28.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M20.2 3.6C17.4 3.6 16.2 5.7 16.2 8.6L14.8 10.9H16.2V13.1C16.2 14.4 17 14.9 18.5 14.8C19.5 14.7 19.9 15.7 19.7 16.9C18.1 18.4 15.9 21.5 15.9 28.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M16.9 11.5H20.1C21.2 11.5 21.8 12.2 21.8 13.5V17.1"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M21.8 17.1C23.7 18.9 26.1 21.6 26.1 24.9C26.1 26.6 24.9 27.5 23.1 27.1C20.9 26.6 18.8 26.7 18.4 25.2C18.1 23.5 19.5 19.4 21.8 17.1Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M22.2 20.3C21.5 21.3 21.7 22.5 22.9 23M20.5 23C20.3 23.9 20.8 24.6 21.7 24.6M24.2 22.3C24.7 23.2 24.3 24.2 23.4 24.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M11.6 16.9C13.3 14.9 12.2 11.7 8.9 11.7H6.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9 9.5L6.1 11.7L9 13.9"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M5.4 15C3.7 17 4.8 20.2 8.1 20.2H10.3"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M8 18L10.9 20.2L8 22.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      </G>
    </Svg>
  );
}

/**
 * Transparent fine-line Friendly Chatbot Head-in-Bubble icon (Insights tab).
 */
export function ChatbotDockIcon({
  size = 28,
  color = COLORS.black,
  strokeWidth = 1.4,
}: DockIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      testID="dock-icon-chatbot">
      <G transform="translate(0.98 1.59) scale(0.939)">
      <Circle cx="16" cy="5.1" r="2" stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M16 7.1V9.6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <Path
        d="M16 9.6C22.4 9.6 26 12.4 26 17.2C26 22 22.4 24.5 16 24.6L12.5 27.6V24.2C8 23.4 6 20.8 6 17.2C6 12.4 9.6 9.6 16 9.6Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M6 14.6C4 14.6 3.8 19.7 6 19.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M26 14.6C28 14.6 28.2 19.7 26 19.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x="9.3"
        y="12.7"
        width="13.4"
        height="9"
        rx="4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x="12.2"
        y="15.1"
        width="2"
        height="2.7"
        rx="1"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Rect
        x="17.8"
        y="15.1"
        width="2"
        height="2.7"
        rx="1"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M14.1 19.1C15 20.2 17 20.2 17.9 19.1"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      </G>
    </Svg>
  );
}
