import Clipboard from '@react-native-clipboard/clipboard';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Check, Copy, Edit3, Plus, Trash2, X} from 'lucide-react-native';
import React, {useRef, useState} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {AerionAlertModal} from '../components/AerionAlertModal';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {ForgotPasswordModal} from '../components/ForgotPasswordModal';
import {FormInput} from '../components/FormInput';
import {
  NameFieldsGroup,
  type NameFieldsErrorMap,
} from '../components/NameFieldsGroup';
import {PasswordConfirmModal} from '../components/PasswordConfirmModal';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {AnimatedPopupModal} from '../components/TransitionModal';
import {useApp} from '../context/AppContext';
import {MAX_CARETAKERS, MIN_CARETAKERS} from '../data/constants';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {hasPasswordAuthProvider} from '../services/firebase';
import {
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  fluidLayout,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {Caretaker} from '../types/models';
import {
  buildFullName,
  generateId,
  isValidEmail,
  isValidPhone,
  resolveFirstName,
  resolveStructuredName,
} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Caretakers'>;

interface CaretakerModalErrors extends NameFieldsErrorMap {
  phone?: string;
  email?: string;
  general?: string;
}

export function CaretakersScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, updateCaretakers, isFirebaseLive} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const scrollViewRef = useRef<ScrollView>(null);
  const caretakers = patient?.caretakers ?? [];

  const [modalVisible, setModalVisible] = useState(false);
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(48);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<CaretakerModalErrors>({});
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingDeleteCt, setPendingDeleteCt] = useState<Caretaker | null>(null);
  const [deleteModalStep, setDeleteModalStep] = useState<
    'none' | 'password-confirm' | 'forgot-password'
  >('none');
  const [alertState, setAlertState] = useState<{
    title: string;
    message: string;
    destructive?: boolean;
    confirmLabel?: string;
    onConfirm?: () => void;
  } | null>(null);

  const openAddModal = () => {
    if (caretakers.length >= MAX_CARETAKERS) {
      setAlertState({
        title: 'Maximum Reached',
        message: `You can register up to ${MAX_CARETAKERS} caregivers.`,
        confirmLabel: 'OK',
      });
      return;
    }
    setEditingId(null);
    setFirstName('');
    setMiddleName('');
    setLastName('');
    setPhone('');
    setEmail('');
    setErrors({});
    setModalVisible(true);
  };

  const openEditModal = (ct: Caretaker) => {
    const parsed = resolveStructuredName(ct);
    setEditingId(ct.id);
    setFirstName(parsed.firstName);
    setMiddleName(parsed.middleName);
    setLastName(parsed.lastName);
    setPhone(ct.phone);
    setEmail(ct.email);
    setErrors({});
    setModalVisible(true);
  };

  const handleSaveCaretaker = async () => {
    const nextErrors: CaretakerModalErrors = {};
    if (!firstName.trim()) {
      nextErrors.firstName = 'First name is required.';
    }
    if (!phone.trim()) {
      nextErrors.phone = 'Phone number is required.';
    } else if (!isValidPhone(phone)) {
      nextErrors.phone = 'Enter a valid phone number.';
    }
    if (!email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!isValidEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const fullName = buildFullName({firstName, middleName, lastName});
      let nextList: Caretaker[];
      if (editingId) {
        nextList = caretakers.map(c =>
          c.id === editingId
            ? {
                ...c,
                firstName: firstName.trim(),
                middleName: middleName.trim(),
                lastName: lastName.trim(),
                fullName,
                phone: phone.trim(),
                email: email.trim().toLowerCase(),
              }
            : c,
        );
      } else {
        nextList = [
          ...caretakers,
          {
            id: generateId('ct'),
            firstName: firstName.trim(),
            middleName: middleName.trim(),
            lastName: lastName.trim(),
            fullName,
            phone: phone.trim(),
            email: email.trim().toLowerCase(),
          },
        ];
      }

      await updateCaretakers(nextList);
      setModalVisible(false);
    } catch (err) {
      setErrors({
        general:
          err instanceof Error ? err.message : 'Unable to save caregiver.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCode = (ct: Caretaker) => {
    if (!ct.linkCode) {
      return;
    }
    Clipboard.setString(ct.linkCode);
    setCopiedId(ct.id);
    setTimeout(() => {
      setCopiedId(prev => (prev === ct.id ? null : prev));
    }, 2000);
  };

  const handleDelete = (ct: Caretaker) => {
    if (caretakers.length <= MIN_CARETAKERS) {
      return;
    }
    setPendingDeleteCt(ct);
    setDeleteModalStep('password-confirm');
  };

  const executeConfirmedDelete = async () => {
    if (!pendingDeleteCt) {
      setDeleteModalStep('none');
      return;
    }
    const targetId = pendingDeleteCt.id;
    const nextList = caretakers.filter(item => item.id !== targetId);
    await updateCaretakers(nextList);
    setPendingDeleteCt(null);
    setDeleteModalStep('none');
  };

  return (
    <View style={styles.safeArea} onLayout={onKeyboardContainerLayout}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry duration={280} translateYStart={6} scaleStart={0.992}>
        <ScrollView
          ref={scrollViewRef}
        contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: contentTopPadding,
              paddingBottom: contentBottomPadding,
            },
          ]}
          showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={staggeredEntry(0)}
          style={styles.countHeader}>
          <Text style={styles.countText}>
            Registered Caregivers ({caretakers.length}/{MAX_CARETAKERS})
          </Text>
        </Animated.View>

        {caretakers.length === 0 ? (
          <Animated.View entering={staggeredEntry(1)} style={styles.cardWrap}>
            <AmbientSurface
              backgroundColor={colors.tonalNeutral}
              borderRadius={RADII.squircle}
              style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Caregivers Linked</Text>
              <Text style={styles.emptyBody}>
                Caregivers are optional. Add up to 4 trusted people and each
                will get their own unique Patient Link Code.
              </Text>
            </AmbientSurface>
          </Animated.View>
        ) : null}

        {caretakers.map((ct, index) => (
          <Animated.View
            key={ct.id}
            entering={staggeredEntry(index + 1)}
            layout={fluidLayout}
            style={styles.cardWrap}
            testID={`caretaker-detail-card-${index + 1}`}>
            <AmbientSurface
              backgroundColor={colors.tonalNeutral}
              borderRadius={RADII.squircle}
              style={styles.cardSurface}>
              <View style={styles.cardTop}>
                <View style={styles.badgePill}>
                  <Text style={styles.cardBadge}>Caregiver {index + 1}</Text>
                </View>
                <View style={styles.cardActions}>
                  <AnimatedPressable
                    onPress={() => openEditModal(ct)}
                    style={styles.actionIconBtn}
                    testID={`edit-caretaker-${index + 1}`}>
                    <Edit3 size={15} color={colors.black} />
                  </AnimatedPressable>
                  {caretakers.length > MIN_CARETAKERS ? (
                    <AnimatedPressable
                      onPress={() => handleDelete(ct)}
                      style={[styles.actionIconBtn, styles.deleteIconBtn]}
                      testID={`delete-caretaker-${index + 1}`}>
                      <Trash2 size={15} color="#1A1D21" />
                    </AnimatedPressable>
                  ) : null}
                </View>
              </View>

              <Text style={styles.ctName}>{ct.fullName}</Text>
              <Text style={styles.ctDetail}>{ct.phone}</Text>
              <Text style={styles.ctDetail}>{ct.email}</Text>

              <View style={styles.linkCodeBox}>
                <View style={styles.linkCodeLeft}>
                  <Text style={styles.linkCodeLabel}>
                    Permanent Patient Link Code
                  </Text>
                  <Text
                    style={styles.linkCodeValue}
                    testID={`caretaker-link-code-${index + 1}`}>
                    {ct.linkCode || 'Generating...'}
                  </Text>
                </View>
                <View style={styles.linkCodeActions}>
                  <AnimatedPressable
                    onPress={() => handleCopyCode(ct)}
                    style={styles.copyCodePill}
                    testID={`copy-caretaker-code-${index + 1}`}>
                    {copiedId === ct.id ? (
                      <Check size={14} color={colors.black} />
                    ) : (
                      <Copy size={14} color={colors.black} />
                    )}
                    <Text style={styles.copyCodeText}>
                      {copiedId === ct.id ? 'Copied' : 'Copy'}
                    </Text>
                  </AnimatedPressable>
                </View>
              </View>
            </AmbientSurface>
          </Animated.View>
        ))}

        {caretakers.length < MAX_CARETAKERS ? (
          <AnimatedPressable
            onPress={openAddModal}
            style={styles.addBtn}
            testID="caretakers-add-btn">
            <Plus size={18} color={isDark ? '#1A1D21' : colors.black} />
            <Text style={styles.addBtnText}>Add Caregiver</Text>
          </AnimatedPressable>
        ) : (
          <View style={styles.limitBanner}>
            <Text style={styles.limitBannerText}>
              Maximum of 4 caregivers reached.
            </Text>
          </View>
        )}
        </ScrollView>

      <StackHeader
        title="Caregiver's Detail"
        onBack={() => navigation.goBack()}
      />
      </ScreenTransitionEntry>

      <AnimatedPopupModal
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
        onBackdropPress={() => setModalVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {editingId ? 'Edit Caregiver' : 'Add Caregiver'}
            </Text>
            <AnimatedPressable
              onPress={() => setModalVisible(false)}
              style={styles.modalCloseBtn}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              accessibilityRole="button"
              accessibilityLabel="Close caregiver modal">
              <X size={18} color={colors.black} />
            </AnimatedPressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.modalScrollContent}>
            <NameFieldsGroup
              firstName={firstName}
              middleName={middleName}
              lastName={lastName}
              onChangeFirstName={v => {
                setFirstName(v);
                setErrors(prev => ({...prev, firstName: undefined}));
              }}
              onChangeMiddleName={setMiddleName}
              onChangeLastName={v => {
                setLastName(v);
                setErrors(prev => ({...prev, lastName: undefined}));
              }}
              errors={{
                firstName: errors.firstName,
                middleName: errors.middleName,
                lastName: errors.lastName,
              }}
              firstPlaceholder="e.g. Riya"
              lastPlaceholder="e.g. Mehta"
              testIdPrefix="modal-caretaker"
            />
            <FormInput
              label="Phone Number"
              value={phone}
              onChangeText={v => {
                setPhone(v);
                setErrors(prev => ({...prev, phone: undefined}));
              }}
              error={errors.phone}
              placeholder="Caregiver phone number"
              keyboardType="phone-pad"
              testID="modal-caretaker-phone"
            />
            <FormInput
              label="Email"
              value={email}
              onChangeText={v => {
                setEmail(v);
                setErrors(prev => ({...prev, email: undefined}));
              }}
              error={errors.email}
              placeholder="Caregiver email"
              keyboardType="email-address"
              autoCapitalize="none"
              testID="modal-caretaker-email"
            />

            {errors.general ? (
              <Text style={styles.errorText}>{errors.general}</Text>
            ) : null}

            <PrimaryButton
              title={editingId ? 'Save Caregiver' : 'Add Caregiver'}
              variant="primary"
              loading={saving}
              onPress={handleSaveCaretaker}
              testID="modal-caretaker-save"
            />
          </ScrollView>
        </View>
        </KeyboardAvoidingView>
      </AnimatedPopupModal>

      <AerionAlertModal
        visible={Boolean(alertState)}
        title={alertState?.title ?? ''}
        message={alertState?.message ?? ''}
        destructive={alertState?.destructive}
        confirmLabel={alertState?.confirmLabel ?? 'OK'}
        cancelLabel={alertState?.onConfirm ? 'Cancel' : undefined}
        onCancel={
          alertState?.onConfirm ? () => setAlertState(null) : undefined
        }
        onConfirm={() => {
          const cb = alertState?.onConfirm;
          setAlertState(null);
          cb?.();
        }}
      />

      <PasswordConfirmModal
        visible={deleteModalStep === 'password-confirm'}
        hasPasswordProvider={!isFirebaseLive || hasPasswordAuthProvider()}
        title="Confirm Removal"
        subtitle={`Enter your account password to delete ${
          pendingDeleteCt
            ? resolveFirstName(pendingDeleteCt) || 'this caregiver'
            : 'this caregiver'
        } from your care circle.`}
        confirmLabel={
          !isFirebaseLive || hasPasswordAuthProvider()
            ? 'Verify & Delete'
            : 'Set Password & Delete'
        }
        destructive
        onConfirmed={executeConfirmedDelete}
        onForgotPassword={() => setDeleteModalStep('forgot-password')}
        onClose={() => {
          setDeleteModalStep('none');
          setPendingDeleteCt(null);
        }}
      />

      <ForgotPasswordModal
        visible={deleteModalStep === 'forgot-password'}
        initialEmail={patient?.email ?? ''}
        initialPhone={patient?.phone ?? ''}
        onSuccess={() => setDeleteModalStep('password-confirm')}
        onClose={() => {
          setDeleteModalStep('none');
          setPendingDeleteCt(null);
        }}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxxl,
  },
  countHeader: {
    marginBottom: SPACING.xl,
  },
  countText: {
    ...TYPOGRAPHY.screenHeader,
    fontSize: 22,
    color: colors.textPrimary,
  },
  cardWrap: {
    marginBottom: SPACING.md,
  },
  cardSurface: {
    padding: SPACING.xl,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  badgePill: {
    backgroundColor: colors.tonalBlue,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  cardBadge: {
    ...TYPOGRAPHY.caption,
    color: colors.black,
  },
  cardActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  actionIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteIconBtn: {
    backgroundColor: colors.warmAlert,
  },
  ctName: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
    marginBottom: 4,
    color: colors.textPrimary,
  },
  ctDetail: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
  },
  emptyCard: {
    padding: SPACING.xl,
  },
  emptyTitle: {
    ...TYPOGRAPHY.cardTitle,
    marginBottom: 4,
    color: colors.textPrimary,
  },
  emptyBody: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  linkCodeBox: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  linkCodeLeft: {
    flex: 1,
  },
  linkCodeLabel: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    fontSize: 11,
  },
  linkCodeValue: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 16,
    letterSpacing: 1.4,
    marginTop: 2,
    color: colors.textPrimary,
  },
  linkCodeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copyCodePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  copyCodeText: {
    ...TYPOGRAPHY.caption,
    color: colors.black,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primaryAccent,
    borderRadius: RADII.full,
    minHeight: 54,
    marginTop: SPACING.md,
  },
  addBtnText: {
    ...TYPOGRAPHY.primaryButton,
    color: isDark ? '#1A1D21' : colors.black,
  },
  limitBanner: {
    backgroundColor: colors.tonalWarm,
    borderRadius: RADII.full,
    padding: SPACING.md,
    alignItems: 'center',
    marginTop: SPACING.md,
  },
  limitBannerText: {
    ...TYPOGRAPHY.caption,
    color: isDark ? '#E6E8EB' : colors.black,
  },
  modalCard: {
    backgroundColor: isDark ? colors.surface3 : 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(168, 207, 240, 0.45)',
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    maxHeight: '94%',
    ...(isDark ? {} : SHADOWS.elevated),
  },
  modalScrollContent: {
    paddingBottom: SPACING.xs,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  modalTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 20,
    color: colors.textPrimary,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    marginBottom: SPACING.sm,
    marginLeft: 6,
  },
});
