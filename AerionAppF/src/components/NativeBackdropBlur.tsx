import React from 'react';
import {
  Platform,
  StyleSheet,
  UIManager,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export interface NativeBackdropBlurProps {
  blurRadius?: number;
  excludeAncestors?: number;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
}

const COMPONENT_NAME = 'AerionBackdropBlur';
const GLOBAL_CACHE_KEY = '__aerionNativeBackdropBlurCache__';

interface NativeBlurCache {
  checked: boolean;
  component: React.ComponentType<NativeBackdropBlurProps> | null;
}

function getBlurCache(): NativeBlurCache {
  const host = globalThis as Record<string, unknown>;
  const existing = host[GLOBAL_CACHE_KEY] as NativeBlurCache | undefined;
  if (existing && typeof existing.checked === 'boolean') {
    return existing;
  }
  const created: NativeBlurCache = {checked: false, component: null};
  host[GLOBAL_CACHE_KEY] = created;
  return created;
}

function isNativeViewRegistered(name: string): boolean {
  try {
    const uiMgr = UIManager as unknown as {
      hasViewManagerConfig?: (componentName: string) => boolean;
      getViewManagerConfig?: (componentName: string) => unknown;
    };
    if (typeof uiMgr.hasViewManagerConfig === 'function') {
      return Boolean(uiMgr.hasViewManagerConfig(name));
    }
    if (typeof uiMgr.getViewManagerConfig === 'function') {
      return Boolean(uiMgr.getViewManagerConfig(name));
    }
  } catch {
    return false;
  }
  return false;
}

function getNativeBlurComponent(): React.ComponentType<NativeBackdropBlurProps> | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return null;
  }
  const cache = getBlurCache();
  if (!cache.checked) {
    cache.checked = true;
    try {
      if (isNativeViewRegistered(COMPONENT_NAME)) {
        // Bridgeless Mode (RN 0.79+): register static ViewConfig once via NativeComponentRegistry
        // (cached on globalThis so Fast Refresh never double-registers in ReactNativeViewConfigRegistry).
        const NativeComponentRegistry =
          require('react-native/Libraries/NativeComponent/NativeComponentRegistry') as {
            get: <T>(
              name: string,
              viewConfigProvider: () => {
                uiViewClassName: string;
                validAttributes: Record<string, boolean>;
              },
            ) => React.ComponentType<T>;
          };

        cache.component = NativeComponentRegistry.get<NativeBackdropBlurProps>(
          COMPONENT_NAME,
          () => ({
            uiViewClassName: COMPONENT_NAME,
            validAttributes: {
              blurRadius: true,
              excludeAncestors: true,
            },
          }),
        );
      }
    } catch {
      cache.component = null;
    }
  }
  return cache.component;
}

export function NativeBackdropBlur({
  blurRadius = 38,
  excludeAncestors = 1,
  style,
}: NativeBackdropBlurProps) {
  const NativeBlur = getNativeBlurComponent();
  if (!NativeBlur) {
    return <View pointerEvents="none" style={[styles.fallback, style]} />;
  }
  return (
    <NativeBlur
      pointerEvents="none"
      blurRadius={blurRadius}
      excludeAncestors={excludeAncestors}
      style={[styles.nativeLayer, style]}
    />
  );
}

const styles = StyleSheet.create({
  nativeLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  fallback: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
  },
});
