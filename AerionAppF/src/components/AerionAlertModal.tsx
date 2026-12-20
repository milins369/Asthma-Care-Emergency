import {AlertTriangle, Info, X} from 'lucide-react-native';
import React, {useMemo} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {RADII, SHADOWS, SPACING, TYPOGRAPHY} from '../theme/theme';
import {AnimatedPressable} from './AnimatedPressable';
import {PopBadge, ValidationShakeView} from './MotionPrimitives';
import {PrimaryButton} from './PrimaryButton';
import {AnimatedPopupModal} from './TransitionModal';

export interface AerionAlertModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

export function AerionAlertModal({
  visible,
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel,
  destructive = false,
  onConfirm,
  onCancel,
}: AerionAlertModalProps) {
  const {colors, isDark} = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const closeHandler = onCancel ?? onConfirm;

  return (
    <AnimatedPopupModal
      visible={visible}
      tintTone={destructive ? 'emergency' : 'neutral'}
      onRequestClose={closeHandler}
      onBackdropPress={closeHandler}>
      <ValidationShakeView triggerKey={visible && destructive ? title : null}>
        <View style={styles.card}>
          <View style={styles.topRow}>
            <View style={styles.topSpacer} />
            <PopBadge activeKey={visible}>
              <View
                style={[
                  styles.iconOrb,
                  destructive ? styles.iconOrbDanger : styles.iconOrbInfo,
                ]}>
                {destructive ? (
                  <AlertTriangle size={24} color={colors.emergencyRed} />
                ) : (
                  <Info size={24} color={colors.textPrimary} />
                )}
              </View>
            </PopBadge>
            <View style={styles.topCloseWrap}>
              <AnimatedPressable
                onPress={closeHandler}
                scaleTo={0.9}
                style={styles.closeIconBtn}
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                accessibilityRole="button"
                accessibilityLabel="Dismiss notice">
                <X size={17} color={colors.textPrimary} />
              </AnimatedPressable>
            </View>
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.actionRow}>
            {cancelLabel && onCancel ? (
              <PrimaryButton
                title={cancelLabel}
                variant="secondary"
                onPress={onCancel}
                style={styles.actionBtn}
              />
            ) : null}
            <PrimaryButton
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              style={styles.actionBtn}
            />
          </View>
        </View>
      </ValidationShakeView>
    </AnimatedPopupModal>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      backgroundColor: isDark ? colors.surface3 : 'rgba(255, 255, 255, 0.94)',
      borderWidth: 1,
      borderColor: isDark
        ? colors.modalBorderSubtle
        : 'rgba(168, 207, 240, 0.45)',
      borderRadius: RADII.xl,
      padding: SPACING.xxl,
      ...(isDark ? {} : SHADOWS.elevated),
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginBottom: SPACING.md,
    },
    topSpacer: {
      width: 34,
    },
    topCloseWrap: {
      width: 34,
      alignItems: 'flex-end',
    },
    closeIconBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.tonalNeutral,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconOrb: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconOrbInfo: {
      backgroundColor: colors.tonalBlue,
    },
    iconOrbDanger: {
      backgroundColor: colors.emergencyRedSoft,
    },
    title: {
      ...TYPOGRAPHY.sectionTitle,
      color: colors.textPrimary,
      fontSize: 21,
      textAlign: 'center',
      marginBottom: SPACING.xs,
    },
    message: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 22,
      marginBottom: SPACING.xl,
    },
    actionRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    actionBtn: {
      flex: 1,
      minHeight: 46,
    },
  });
