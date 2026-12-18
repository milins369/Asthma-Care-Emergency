import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

const OPTIONS = {
  enableVibrateFallback: true,
  ignoreAndroidSystemSettings: false,
};

export function triggerHapticLight(): void {
  try {
    ReactNativeHapticFeedback.trigger('impactLight', OPTIONS);
  } catch {
    // Graceful no-op in test or unsupported environments
  }
}

export function triggerHapticWarning(): void {
  try {
    ReactNativeHapticFeedback.trigger('notificationWarning', OPTIONS);
  } catch {
    // Graceful no-op in test or unsupported environments
  }
}

export function triggerHapticSuccess(): void {
  try {
    ReactNativeHapticFeedback.trigger('notificationSuccess', OPTIONS);
  } catch {
    // Graceful no-op in test or unsupported environments
  }
}
