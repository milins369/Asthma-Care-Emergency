import {AlertTriangle, Info} from 'lucide-react-native';
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {
  COLORS,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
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

/**
 * Custom Aerion confirmation/notice modal replacing Android's native Alert.alert popups.
 */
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
  return (
    <AnimatedPopupModal
      visible={visible}
      tintTone={destructive ? 'emergency' : 'neutral'}
      onRequestClose={onCancel ?? onConfirm}
      onBackdropPress={onCancel ?? onConfirm}>
      <View style={styles.card}>
        <View
          style={[
            styles.iconOrb,
            destructive ? styles.iconOrbDanger : styles.iconOrbInfo,
          ]}>
          {destructive ? (
            <AlertTriangle size={24} color={COLORS.emergencyRed} />
          ) : (
            <Info size={24} color={COLORS.black} />
          )}
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>

        <View style={styles.actionRow}>
          {cancelLabel && onCancel ? (
            <PrimaryButton
              title={cancelLabel}
              variant="secondary"
              transitionRole="popup"
              onPress={onCancel}
              style={styles.actionBtn}
            />
          ) : null}
          <PrimaryButton
            title={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            transitionRole="popup"
            onPress={onConfirm}
            style={styles.actionBtn}
          />
        </View>
      </View>
    </AnimatedPopupModal>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(168, 207, 240, 0.45)',
    borderRadius: RADII.xl,
    padding: SPACING.xxl,
    ...SHADOWS.elevated,
  },
  iconOrb: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: SPACING.md,
  },
  iconOrbInfo: {
    backgroundColor: COLORS.tonalBlue,
  },
  iconOrbDanger: {
    backgroundColor: COLORS.emergencyRedSoft,
  },
  title: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 21,
    textAlign: 'center',
    marginBottom: SPACING.xs,
  },
  message: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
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
