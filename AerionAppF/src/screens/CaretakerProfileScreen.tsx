import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {CheckCircle2, Lock} from 'lucide-react-native';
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
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {FormInput} from '../components/FormInput';
import {PopBadge} from '../components/MotionPrimitives';
import {
  NameFieldsGroup,
  type NameFieldsErrorMap,
} from '../components/NameFieldsGroup';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  bannerEnter,
  bannerExit,
  staggeredEntry,
} from '../theme/theme';
import {resolveStructuredName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'CaretakerProfile'>;

export function CaretakerProfileScreen({navigation}: Props) {
  const {session, updateCaretakerName} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(SPACING.xxxl);
  const scrollViewRef = useRef<ScrollView>(null);
  const caretaker = session?.caretaker;

  const initialName = resolveStructuredName(caretaker);
  const [firstName, setFirstName] = useState(initialName.firstName);
  const [middleName, setMiddleName] = useState(initialName.middleName);
  const [lastName, setLastName] = useState(initialName.lastName);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<NameFieldsErrorMap>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSaveName = async () => {
    setErrorMessage(null);
    setSavedBanner(false);
    const nextErrors: NameFieldsErrorMap = {};
    if (!firstName.trim()) {
      nextErrors.firstName = 'First name is required.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      await updateCaretakerName({
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
      });
      setSavedBanner(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update name.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry duration={280} translateYStart={6} scaleStart={0.992}>
        <KeyboardAvoidingView
          style={styles.flex}
          onLayout={onKeyboardContainerLayout}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingTop: contentTopPadding,
                paddingBottom: contentBottomPadding,
              },
            ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Animated.View entering={staggeredEntry(0)}>
            <AmbientSurface
              backgroundColor={COLORS.tonalBlue}
              borderRadius={RADII.lg}
              style={styles.infoBanner}>
              <Text style={styles.infoBannerText}>
                You can update your display name below. Phone number, email, and
                Patient Link Code are locked and managed from the patient's
                account.
              </Text>
            </AmbientSurface>
          </Animated.View>

          <Animated.View entering={staggeredEntry(1)}>
            <NameFieldsGroup
              firstName={firstName}
              middleName={middleName}
              lastName={lastName}
              onChangeFirstName={v => {
                setFirstName(v);
                setFieldErrors(prev => ({...prev, firstName: undefined}));
                setErrorMessage(null);
              }}
              onChangeMiddleName={v => {
                setMiddleName(v);
                setErrorMessage(null);
              }}
              onChangeLastName={v => {
                setLastName(v);
                setFieldErrors(prev => ({...prev, lastName: undefined}));
                setErrorMessage(null);
              }}
              errors={{
                firstName: fieldErrors.firstName,
                middleName: fieldErrors.middleName,
                lastName: fieldErrors.lastName ?? errorMessage ?? undefined,
              }}
              firstPlaceholder="First name"
              lastPlaceholder="Last name"
              testIdPrefix="caretaker-profile"
            />

            <FormInput
              label="Phone Number (Read-Only)"
              value={caretaker?.phone ?? ''}
              editable={false}
              style={styles.lockedInput}
              rightAdornment={<Lock size={16} color={COLORS.textMuted} />}
              testID="caretaker-profile-phone-readonly"
            />

            <FormInput
              label="Email (Read-Only)"
              value={caretaker?.email ?? ''}
              editable={false}
              style={styles.lockedInput}
              rightAdornment={<Lock size={16} color={COLORS.textMuted} />}
              testID="caretaker-profile-email-readonly"
            />

            <FormInput
              label="Patient Link Code (Read-Only)"
              value={caretaker?.linkCode ?? session?.linkCode ?? ''}
              editable={false}
              style={styles.lockedInput}
              rightAdornment={<Lock size={16} color={COLORS.textMuted} />}
              testID="caretaker-profile-code-readonly"
            />
          </Animated.View>

          {savedBanner ? (
            <Animated.View
              entering={bannerEnter}
              exiting={bannerExit}
              style={styles.successBanner}
              testID="caretaker-profile-saved-banner">
              <PopBadge activeKey={savedBanner}>
                <CheckCircle2 size={16} color={COLORS.black} />
              </PopBadge>
              <Text style={styles.successText}>Name updated successfully.</Text>
            </Animated.View>
          ) : null}

          <Animated.View entering={staggeredEntry(2)}>
            <PrimaryButton
              title="Save Name"
              variant="primary"
              loading={saving}
              onPress={handleSaveName}
              style={styles.saveBtn}
              testID="caretaker-profile-save-btn"
            />
          </Animated.View>
          </ScrollView>
      </KeyboardAvoidingView>

      <StackHeader
        title="Your Profile"
        onBack={() => navigation.goBack()}
      />
      </ScreenTransitionEntry>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxxl,
  },
  infoBanner: {
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
  },
  infoBannerText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
    lineHeight: 19,
  },
  lockedInput: {
    color: COLORS.textSecondary,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.tonalBlue,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  successText: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
  },
  saveBtn: {
    marginTop: SPACING.md,
  },
});
