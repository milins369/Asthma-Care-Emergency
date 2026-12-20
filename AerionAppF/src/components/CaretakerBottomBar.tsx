import {Bell, Home} from 'lucide-react-native';
import React from 'react';
import {Platform, StyleSheet, Text, View} from 'react-native';
import {RADII, SHADOWS, SPACING, TYPOGRAPHY} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {AnimatedPressable} from './AnimatedPressable';
import {FrostedGlassLayer} from './FrostedGlassOverlay';
import {PopBadge} from './MotionPrimitives';

export type CaretakerTabKey = 'Dashboard' | 'Medications';

export interface CaretakerBottomBarProps {
  activeTab: CaretakerTabKey;
  onSelectTab: (tab: CaretakerTabKey) => void;
}

/**
 * Floating frosted pill dock strictly for Caretakers (Dashboard + Inhaler & Alarms).
 */
export function CaretakerBottomBar({
  activeTab,
  onSelectTab,
}: CaretakerBottomBarProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const renderTab = (
    key: CaretakerTabKey,
    label: string,
    Icon: typeof Home,
    testId: string,
  ) => {
    const isActive = activeTab === key;
    return (
      <AnimatedPressable
        key={key}
        onPress={() => onSelectTab(key)}
        scaleTo={0.95}
        hoverScaleTo={1.02}
        style={[styles.tabPill, isActive && styles.tabPillActive]}
        testID={testId}
        accessibilityRole="tab"
        accessibilityState={{selected: isActive}}>
        <PopBadge activeKey={isActive}>
          <Icon
            size={19}
            color={
              isActive
                ? isDark
                  ? '#1A1D21'
                  : colors.black
                : colors.textSecondary
            }
            strokeWidth={isActive ? 2.2 : 1.75}
          />
        </PopBadge>
        <Text
          style={[styles.tabLabel, isActive && styles.tabLabelActive]}
          numberOfLines={1}>
          {label}
        </Text>
      </AnimatedPressable>
    );
  };

  return (
    <View style={styles.anchor} pointerEvents="box-none">
      <View style={styles.floatingDock} testID="caretaker-bottom-bar">
        <FrostedGlassLayer blurRadius={38} veilOpacity={0.56} />
        {renderTab('Dashboard', 'Dashboard', Home, 'caretaker-tab-dashboard')}
        {renderTab(
          'Medications',
          'Inhaler & Alarms',
          Bell,
          'caretaker-tab-medications',
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  anchor: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 22 : 16,
    left: SPACING.xl,
    right: SPACING.xl,
    zIndex: 40,
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: isDark ? colors.cardBorderSubtle : 'rgba(255, 255, 255, 0.85)',
    overflow: 'hidden',
    borderRadius: RADII.full,
    padding: 6,
    gap: SPACING.xs,
    ...(isDark ? {} : SHADOWS.floatingDock),
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
    borderRadius: RADII.full,
  },
  tabPillActive: {
    backgroundColor: colors.primaryAccent,
  },
  tabLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: 'center',
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: isDark ? '#1A1D21' : colors.black,
  },
});
