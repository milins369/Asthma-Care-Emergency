import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import {
  DARK_AQI_COLORS,
  DARK_COLORS,
  LIGHT_AQI_COLORS,
  LIGHT_COLORS,
  type AqiPalette,
  type ThemeColors,
} from './colors';

export type ThemeMode = 'light' | 'dark';

export interface ThemeToggleOrigin {
  cx: number;
  cy: number;
}

export interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  aqiColors: AqiPalette;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: (origin?: ThemeToggleOrigin) => void;
}

const THEME_STORAGE_KEY = '@aerion_theme';

const DEFAULT_VALUE: ThemeContextValue = {
  mode: 'light',
  isDark: false,
  colors: LIGHT_COLORS,
  aqiColors: LIGHT_AQI_COLORS,
  setThemeMode: () => {},
  toggleTheme: () => {},
};

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_VALUE);

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function ThemeProvider({children}: {children: React.ReactNode}) {
  const [mode, setMode] = useState<ThemeMode>('light');
  const [overlayState, setOverlayState] = useState<{
    cx: number;
    cy: number;
    color: string;
    key: number;
  } | null>(null);

  const revealProgress = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const toggleLockRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then(saved => {
        if (mounted && (saved === 'dark' || saved === 'light')) {
          setMode(saved);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const persistMode = useCallback((next: ThemeMode) => {
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
  }, []);

  const setThemeMode = useCallback(
    (next: ThemeMode) => {
      setMode(next);
      persistMode(next);
    },
    [persistMode],
  );

  const toggleTheme = useCallback(
    (origin?: ThemeToggleOrigin) => {
      if (toggleLockRef.current) {
        return;
      }
      toggleLockRef.current = true;
      const {width, height} = Dimensions.get('window');
      const cx = origin?.cx ?? width * 0.85;
      const cy = origin?.cy ?? 72;
      const next: ThemeMode = mode === 'dark' ? 'light' : 'dark';
      const targetBg = next === 'dark' ? DARK_COLORS.canvas : LIGHT_COLORS.canvas;

      setOverlayState({cx, cy, color: targetBg, key: Date.now()});
      revealProgress.setValue(0);
      overlayOpacity.setValue(0.92);

      // Smooth circular expanding reveal wave from the toggle button coordinates
      Animated.timing(revealProgress, {
        toValue: 1,
        duration: 380,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start(() => {
        setMode(next);
        persistMode(next);
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start(() => {
          setOverlayState(null);
          toggleLockRef.current = false;
        });
      });
    },
    [mode, overlayOpacity, persistMode, revealProgress],
  );

  const isDark = mode === 'dark';
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const aqiColors = isDark ? DARK_AQI_COLORS : LIGHT_AQI_COLORS;

  const value = useMemo<ThemeContextValue>(
    () => ({mode, isDark, colors, aqiColors, setThemeMode, toggleTheme}),
    [mode, isDark, colors, aqiColors, setThemeMode, toggleTheme],
  );

  const {width, height} = Dimensions.get('window');
  const maxRadius = Math.hypot(width, height) * 1.1;
  const circleDiameter = 88;
  const finalScale = maxRadius / (circleDiameter / 2);

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar
        translucent
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={isDark ? '#121417' : 'transparent'}
      />
      <View style={[styles.root, {backgroundColor: colors.canvas}]}>
        {children}
        {overlayState ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.overlayLayer, {opacity: overlayOpacity}]}>
            <Animated.View
              style={{
                position: 'absolute',
                left: overlayState.cx - circleDiameter / 2,
                top: overlayState.cy - circleDiameter / 2,
                width: circleDiameter,
                height: circleDiameter,
                borderRadius: circleDiameter / 2,
                backgroundColor: overlayState.color,
                transform: [
                  {
                    scale: revealProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.2, finalScale],
                    }),
                  },
                ],
              }}
            />
          </Animated.View>
        ) : null}
      </View>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  overlayLayer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    zIndex: 9999,
    elevation: 9999,
  },
});
