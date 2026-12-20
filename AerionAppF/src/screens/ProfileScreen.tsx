import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Calendar, CheckCircle2, Edit3, Users} from 'lucide-react-native';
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
import {AerionDatePickerModal} from '../components/AerionDatePickerModal';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {BloodGroupSelector} from '../components/BloodGroupSelector';
import {CheckboxRow, TriggerPillChip} from '../components/CheckboxRow';
import {ForgotPasswordModal} from '../components/ForgotPasswordModal';
import {FormInput} from '../components/FormInput';
import {LocationSelector} from '../components/LocationSelector';
import {PopBadge} from '../components/MotionPrimitives';
import {
  NameFieldsGroup,
  type NameFieldsErrorMap,
} from '../components/NameFieldsGroup';
import {PasswordConfirmModal} from '../components/PasswordConfirmModal';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import {DEMO_DEFAULT_LOCATION, RESPIRATORY_TRIGGERS} from '../data/constants';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {
  checkPhoneAvailableForSignup,
  hasPasswordAuthProvider,
} from '../services/firebase';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
  bannerEnter,
  bannerExit,
  fluidLayout,
  smoothFadeIn,
  staggeredEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {LocationData} from '../types/models';
import {
  buildFullName,
  formatDisplayDate,
  isValidEmail,
  isValidPhone,
  normalizeDobToIso,
  normalizePhone,
  parseIsoDateSafe,
  resolveStructuredName,
  toIsoDateString,
} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Profile'>;

interface ProfileErrors extends NameFieldsErrorMap {
  phone?: string;
  email?: string;
  otherTrigger?: string;
  location?: string;
  general?: string;
}

export function ProfileScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, updateProfile, isFirebaseLive} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(SPACING.xxxl);

  const [isEditing, setIsEditing] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);
  const hasToggledModeRef = useRef(false);

  const initialName = resolveStructuredName(patient);
  const [firstName, setFirstName] = useState(initialName.firstName);
  const [middleName, setMiddleName] = useState(initialName.middleName);
  const [lastName, setLastName] = useState(initialName.lastName);
  const [phone, setPhone] = useState(patient?.phone ?? '');
  const [email, setEmail] = useState(patient?.email ?? '');
  const [dob, setDob] = useState(patient?.dob ?? '');
  const [bloodGroup, setBloodGroup] = useState(patient?.bloodGroup ?? '');
  const [showDobPicker, setShowDobPicker] = useState(false);

  const [triggers, setTriggers] = useState<string[]>(patient?.triggers ?? []);
  const [otherTrigger, setOtherTrigger] = useState(patient?.otherTrigger ?? '');
  const [location, setLocation] = useState<LocationData>(
    patient?.location ?? {...DEMO_DEFAULT_LOCATION},
  );
  const [isResidencySame, setIsResidencySame] = useState<boolean>(
    patient?.isResidencySameAsCurrent ?? true,
  );

  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [savedBanner, setSavedBanner] = useState(false);
  const [activeModal, setActiveModal] = useState<
    'none' | 'password-confirm' | 'forgot-password'
  >('none');

  const syncDraftFromPatient = () => {
    const latestName = resolveStructuredName(patient);
    setFirstName(latestName.firstName);
    setMiddleName(latestName.middleName);
    setLastName(latestName.lastName);
    setPhone(patient?.phone ?? '');
    setEmail(patient?.email ?? '');
    setDob(patient?.dob ?? '');
    setBloodGroup(patient?.bloodGroup ?? '');
    setTriggers(patient?.triggers ?? []);
    setOtherTrigger(patient?.otherTrigger ?? '');
    setLocation(patient?.location ?? {...DEMO_DEFAULT_LOCATION});
    setIsResidencySame(patient?.isResidencySameAsCurrent ?? true);
    setShowDobPicker(false);
    setActiveModal('none');
    setErrors({});
  };

  const switchEditMode = (nextEditing: boolean) => {
    hasToggledModeRef.current = true;
    setIsEditing(nextEditing);
    scrollViewRef.current?.scrollTo({y: 0, animated: true});
  };

  const handleStartEdit = () => {
    syncDraftFromPatient();
    setSavedBanner(false);
    switchEditMode(true);
  };

  const handleCancelEdit = () => {
    syncDraftFromPatient();
    switchEditMode(false);
  };

  const handleConfirmDob = (selected: Date) => {
    setDob(toIsoDateString(selected));
    setShowDobPicker(false);
  };

  const toggleTrigger = (trigger: string) => {
    setTriggers(prev =>
      prev.includes(trigger)
        ? prev.filter(item => item !== trigger)
        : [...prev, trigger],
    );
  };

  const hasOther = triggers.includes('Other');

  const performProfileSave = async () => {
    setErrors({});
    setSaving(true);
    try {
      await updateProfile({
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        fullName: buildFullName({firstName, middleName, lastName}),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        dob,
        bloodGroup,
        triggers,
        otherTrigger: hasOther ? otherTrigger.trim() : '',
        location: {
          country: location.country.trim(),
          state: location.state.trim(),
          city: location.city.trim(),
          ...(location.countryCode?.trim()
            ? {countryCode: location.countryCode.trim()}
            : {}),
          ...(location.stationId?.trim()
            ? {stationId: location.stationId.trim()}
            : {}),
        },
        isResidencySameAsCurrent: isResidencySame,
      });
      setActiveModal('none');
      setSavedBanner(true);
      switchEditMode(false);
    } catch (err) {
      setActiveModal('none');
      setErrors({
        general:
          err instanceof Error ? err.message : 'Could not update profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const nextErrors: ProfileErrors = {};
    setSavedBanner(false);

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
    if (hasOther && !otherTrigger.trim()) {
      nextErrors.otherTrigger = 'Please specify your custom trigger.';
    }
    if (
      !location.country.trim() ||
      !location.state.trim() ||
      !location.city.trim()
    ) {
      nextErrors.location = 'Please provide Country, State, and City.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const origName = resolveStructuredName(patient);
    const origLocation = patient?.location ?? DEMO_DEFAULT_LOCATION;
    const sortedTriggers = (list?: string[]) =>
      [...(list ?? [])].sort().join('|');
    const nextOtherTrigger = hasOther ? otherTrigger.trim() : '';

    const hasProfileChanges =
      firstName.trim() !== origName.firstName ||
      middleName.trim() !== origName.middleName ||
      lastName.trim() !== origName.lastName ||
      phone.trim() !== (patient?.phone ?? '').trim() ||
      email.trim().toLowerCase() !==
        (patient?.email ?? '').trim().toLowerCase() ||
      normalizeDobToIso(dob) !== normalizeDobToIso(patient?.dob ?? '') ||
      bloodGroup !== (patient?.bloodGroup ?? '') ||
      sortedTriggers(triggers) !== sortedTriggers(patient?.triggers) ||
      nextOtherTrigger !== (patient?.otherTrigger ?? '').trim() ||
      location.country.trim() !== (origLocation.country ?? '').trim() ||
      location.state.trim() !== (origLocation.state ?? '').trim() ||
      location.city.trim() !== (origLocation.city ?? '').trim() ||
      (location.stationId ?? '').trim() !==
        (origLocation.stationId ?? '').trim() ||
      isResidencySame !== (patient?.isResidencySameAsCurrent ?? true);

    if (!hasProfileChanges) {
      setErrors({});
      switchEditMode(false);
      return;
    }

    if (
      isFirebaseLive &&
      normalizePhone(phone) !== normalizePhone(patient?.phone ?? '')
    ) {
      setSaving(true);
      try {
        const available = await checkPhoneAvailableForSignup(phone);
        if (!available) {
          setErrors({
            phone:
              'This phone number is already registered with another account.',
          });
          return;
        }
      } catch (err) {
        if (
          err instanceof Error &&
          /already|exists|registered/i.test(err.message)
        ) {
          setErrors({phone: err.message});
          return;
        }
      } finally {
        setSaving(false);
      }
    }

    setActiveModal('password-confirm');
  };

  const initialDobDate = parseIsoDateSafe(dob);

  const displayName = resolveStructuredName(patient);

  const renderViewField = (label: string, value: string, isLast?: boolean) => (
    <View style={[styles.viewFieldRow, isLast && styles.viewFieldRowLast]}>
      <Text style={styles.viewFieldLabel}>{label}</Text>
      <Text style={styles.viewFieldValue}>{value || 'Not provided'}</Text>
    </View>
  );

  const activeTriggers = patient?.triggers ?? triggers;
  const activeBloodGroup = patient?.bloodGroup || bloodGroup;
  const activeLocation = patient?.location ?? location;
  const activeResidency = patient?.isResidencySameAsCurrent ?? isResidencySame;

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry
        duration={280}
        translateYStart={6}
        scaleStart={0.992}>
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
            {/* Ambient Caregiver Link Codes Banner */}
            <Animated.View entering={staggeredEntry(0)}>
              <AmbientSurface
                backgroundColor={colors.tonalBlue}
                glowColor={colors.tonalBlueGlow}
                borderRadius={RADII.squircle}
                style={styles.uidSurface}>
                <View style={styles.uidLeft}>
                  <Text style={styles.uidLabel}>Caregiver Access</Text>
                  <Text style={styles.caretakerBannerTitle}>
                    {patient?.caretakers?.length
                      ? `${patient.caretakers.length} Caregiver${
                          patient.caretakers.length > 1 ? 's' : ''
                        } Linked`
                      : 'No Caregivers Linked'}
                  </Text>
                  <Text style={styles.uidHelper}>
                    {patient?.caretakers?.length
                      ? 'Each caregiver gets their own unique Patient Link Code in Caregivers.'
                      : 'Adding a caregiver is optional (0 to 4).'}
                  </Text>
                </View>

                <AnimatedPressable
                  onPress={() => navigation.navigate('Caretakers')}
                  style={styles.copyBtn}
                  testID="profile-manage-caretakers-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Manage caregivers and link codes">
                  <Users size={15} color={colors.black} />
                  <Text style={styles.copyBtnText}>Manage</Text>
                </AnimatedPressable>
              </AmbientSurface>
            </Animated.View>

            {savedBanner ? (
              <Animated.View
                entering={bannerEnter}
                exiting={bannerExit}
                style={styles.successBanner}
                testID="profile-saved-banner">
                <PopBadge activeKey={savedBanner}>
                  <CheckCircle2 size={16} color={colors.black} />
                </PopBadge>
                <Text style={styles.successText}>
                  Profile changes saved.
                </Text>
              </Animated.View>
            ) : null}

            <Animated.View
              key={isEditing ? 'edit' : 'view'}
              layout={fluidLayout}
              entering={hasToggledModeRef.current ? smoothFadeIn : undefined}>
              {!isEditing ? (
                /* VIEW-ONLY SUMMARY MODE (Default) */
                <View testID="profile-view-mode">
                  <AmbientSurface
                    backgroundColor={colors.tonalNeutral}
                    borderRadius={RADII.squircle}
                    style={styles.viewSectionSurface}>
                    <Text style={styles.sectionTitle}>Personal Details</Text>
                    {renderViewField(
                      'First Name',
                      displayName.firstName || firstName,
                    )}
                    {renderViewField(
                      'Middle Name',
                      displayName.middleName || 'Not provided',
                    )}
                    {renderViewField(
                      'Last Name',
                      displayName.lastName || lastName || 'Not provided',
                    )}
                    {renderViewField('Phone Number', patient?.phone ?? phone)}
                    {renderViewField('Email', patient?.email ?? email)}
                    {renderViewField(
                      'Date of Birth',
                      patient?.dob ?? dob
                        ? formatDisplayDate(patient?.dob ?? dob)
                        : '',
                      true,
                    )}
                  </AmbientSurface>

                  <AmbientSurface
                    backgroundColor={colors.tonalNeutral}
                    borderRadius={RADII.squircle}
                    style={styles.viewSectionSurface}>
                    <Text style={styles.sectionTitle}>Blood Group</Text>
                    <View style={styles.selectedPillRow}>
                      <View
                        style={
                          activeBloodGroup
                            ? styles.selectedValuePill
                            : styles.emptyValuePill
                        }>
                        <Text
                          style={
                            activeBloodGroup
                              ? styles.selectedValueText
                              : styles.emptyValueText
                          }>
                          {activeBloodGroup || 'Not selected'}
                        </Text>
                      </View>
                    </View>
                  </AmbientSurface>

                  <AmbientSurface
                    backgroundColor={colors.tonalNeutral}
                    borderRadius={RADII.squircle}
                    style={styles.viewSectionSurface}>
                    <Text style={styles.sectionTitle}>
                      Respiratory Triggers
                    </Text>
                    {activeTriggers.length > 0 ? (
                      <View style={styles.pillCloud}>
                        {activeTriggers.map(item => (
                          <View key={item} style={styles.selectedValuePill}>
                            <Text style={styles.selectedValueText}>
                              {item === 'Other' && patient?.otherTrigger
                                ? `Other: ${patient.otherTrigger}`
                                : item}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.emptyValueNote}>
                        No triggers recorded yet.
                      </Text>
                    )}
                  </AmbientSurface>

                  <AmbientSurface
                    backgroundColor={colors.tonalNeutral}
                    borderRadius={RADII.squircle}
                    style={styles.viewSectionSurface}>
                    <Text style={styles.sectionTitle}>
                      Location & Residency
                    </Text>
                    {renderViewField(
                      'Location',
                      `${activeLocation.city}, ${activeLocation.state}, ${activeLocation.country}`,
                    )}
                    {renderViewField(
                      'Residency Same as Current',
                      activeResidency ? 'Yes' : 'No',
                      true,
                    )}
                  </AmbientSurface>

                  <PrimaryButton
                    title="Edit Profile"
                    variant="primary"
                    onPress={handleStartEdit}
                    style={styles.editBottomBtn}
                    testID="profile-edit-btn"
                  />
                </View>
              ) : (
                /* EDIT MODE (Unlocked after pressing Edit) */
                <View testID="profile-edit-mode">
                  <Text style={styles.sectionTitle}>Personal Details</Text>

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
                    testIdPrefix="profile"
                  />

                  <FormInput
                    label="Phone Number"
                    value={phone}
                    onChangeText={v => {
                      setPhone(v);
                      setErrors(prev => ({...prev, phone: undefined}));
                    }}
                    error={errors.phone}
                    keyboardType="phone-pad"
                    testID="profile-phone"
                  />

                  <FormInput
                    label="Email"
                    value={email}
                    onChangeText={v => {
                      setEmail(v);
                      setErrors(prev => ({...prev, email: undefined}));
                    }}
                    error={errors.email}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    testID="profile-email"
                  />

                  <View style={styles.dobWrapper}>
                    <Text style={styles.dobLabel}>
                      Date of Birth (YYYY-MM-DD)
                    </Text>
                    <AnimatedPressable
                      onPress={() => setShowDobPicker(true)}
                      style={styles.dobPill}>
                      <Text style={styles.dobValue}>
                        {dob ? formatDisplayDate(dob) : 'YYYY-MM-DD'}
                      </Text>
                      <Calendar size={18} color={colors.textSecondary} />
                    </AnimatedPressable>
                  </View>

                  <View style={styles.hairline} />

                  <Text style={styles.sectionTitle}>Blood Group</Text>
                  <View style={styles.bloodGroupSection}>
                    <BloodGroupSelector
                      value={bloodGroup}
                      onChange={setBloodGroup}
                    />
                  </View>

                  <View style={styles.hairline} />

                  <Text style={styles.sectionTitle}>Respiratory Triggers</Text>
                  <View style={styles.pillCloud}>
                    {RESPIRATORY_TRIGGERS.map(item => (
                      <TriggerPillChip
                        key={item}
                        label={item}
                        selected={triggers.includes(item)}
                        onPress={() => toggleTrigger(item)}
                      />
                    ))}
                  </View>

                  {hasOther ? (
                    <Animated.View
                      entering={smoothFadeIn}
                      layout={fluidLayout}
                      style={styles.otherInputWrap}>
                      <FormInput
                        label="Custom Trigger"
                        value={otherTrigger}
                        onChangeText={v => {
                          setOtherTrigger(v);
                          setErrors(prev => ({
                            ...prev,
                            otherTrigger: undefined,
                          }));
                        }}
                        error={errors.otherTrigger}
                        placeholder="Specify custom trigger"
                      />
                    </Animated.View>
                  ) : null}

                  <View style={styles.hairline} />

                  <Text style={styles.sectionTitle}>Residency & Location</Text>
                  <Text style={styles.residencyQuestion}>
                    Your Country, State, and City help caregivers view air
                    quality for your area.
                  </Text>
                  <LocationSelector
                    value={location}
                    includeAqiStations={false}
                    onChange={next => {
                      setLocation(next);
                      setErrors(prev => ({...prev, location: undefined}));
                    }}
                  />
                  {errors.location ? (
                    <Animated.Text
                      entering={smoothFadeIn}
                      style={styles.inlineErrorText}>
                      {errors.location}
                    </Animated.Text>
                  ) : null}

                  <Text style={styles.residencyQuestion}>
                    Location of residency — is it the same as where you live
                    right now?
                  </Text>
                  <CheckboxRow
                    label="Yes"
                    checked={isResidencySame === true}
                    onPress={() => setIsResidencySame(true)}
                    radio
                  />
                  <CheckboxRow
                    label="No"
                    checked={isResidencySame === false}
                    onPress={() => setIsResidencySame(false)}
                    radio
                  />

                  {errors.general ? (
                    <Animated.Text
                      entering={smoothFadeIn}
                      style={styles.inlineErrorText}>
                      {errors.general}
                    </Animated.Text>
                  ) : null}

                  <View style={styles.editActionGroup}>
                    <PrimaryButton
                      title="Save Profile Changes"
                      variant="primary"
                      loading={saving}
                      onPress={handleSave}
                      testID="profile-save-btn"
                    />
                    <PrimaryButton
                      title="Cancel"
                      variant="secondary"
                      onPress={handleCancelEdit}
                      testID="profile-cancel-btn"
                    />
                  </View>
                </View>
              )}
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>

        <StackHeader
          title="Your Profile"
          onBack={() => navigation.goBack()}
          rightElement={
            !isEditing ? (
              <AnimatedPressable
                onPress={handleStartEdit}
                style={styles.headerEditPill}
                testID="profile-header-edit-btn">
                <Edit3 size={14} color={colors.black} />
                <Text style={styles.headerEditText}>Edit</Text>
              </AnimatedPressable>
            ) : (
              <AnimatedPressable
                onPress={handleCancelEdit}
                style={styles.headerCancelPill}
                testID="profile-header-cancel-btn">
                <Text style={styles.headerCancelText}>Cancel</Text>
              </AnimatedPressable>
            )
          }
        />
      </ScreenTransitionEntry>

      <AerionDatePickerModal
        visible={showDobPicker}
        value={initialDobDate}
        title="Date of Birth"
        minimumDate={new Date(1910, 0, 1)}
        maximumDate={new Date()}
        onConfirm={handleConfirmDob}
        onClose={() => setShowDobPicker(false)}
      />

      <AerionAlertModal
        visible={activeModal === 'password-confirm'}
        title="Confirm Changes"
        message="Do you want to confirm changes?"
        confirmLabel="Yes"
        cancelLabel="No"
        onCancel={() => setActiveModal('none')}
        onConfirm={() => {
          setActiveModal('none');
          performProfileSave();
        }}
      />

      <ForgotPasswordModal
        visible={activeModal === 'forgot-password'}
        initialEmail={patient?.email ?? email}
        initialPhone={patient?.phone ?? phone}
        onSuccess={() => {
          setActiveModal('password-confirm');
        }}
        onClose={() => setActiveModal('none')}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.white,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  headerEditPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryAccent,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  headerEditText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13,
    color: isDark ? '#1A1D21' : colors.black,
  },
  headerCancelPill: {
    backgroundColor: colors.tonalNeutral,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  headerCancelText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13,
    color: colors.black,
  },
  uidSurface: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.xl,
    marginBottom: SPACING.xl,
  },
  uidLeft: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  uidLabel: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  caretakerBannerTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontSize: 21,
    marginVertical: 3,
  },
  uidHelper: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 1,
  },
  copyBtnText: {
    ...TYPOGRAPHY.label,
    color: colors.black,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.tonalBlue,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  successText: {
    ...TYPOGRAPHY.body,
    color: colors.black,
  },
  viewSectionSurface: {
    padding: SPACING.xl,
    marginBottom: SPACING.lg,
  },
  viewFieldRow: {
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  viewFieldRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  viewFieldLabel: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
    marginBottom: 2,
  },
  viewFieldValue: {
    ...TYPOGRAPHY.body,
    color: colors.black,
  },
  selectedPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectedValuePill: {
    backgroundColor: colors.primaryAccent,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  emptyValuePill: {
    backgroundColor: colors.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  selectedValueText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    color: isDark ? '#1A1D21' : colors.black,
  },
  emptyValueText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    color: colors.textSecondary,
  },
  emptyValueNote: {
    ...TYPOGRAPHY.body,
    color: colors.textMuted,
  },
  editBottomBtn: {
    marginTop: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    marginBottom: SPACING.md,
  },
  hairline: {
    height: 1,
    backgroundColor: colors.hairline,
    marginVertical: SPACING.xl,
  },
  bloodGroupSection: {
    marginBottom: SPACING.xs,
  },
  dobWrapper: {
    marginBottom: SPACING.sm,
  },
  dobLabel: {
    ...TYPOGRAPHY.label,
    color: colors.textSecondary,
    marginBottom: 6,
    marginLeft: 4,
  },
  dobPill: {
    minHeight: 52,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tonalNeutral,
  },
  dobValue: {
    ...TYPOGRAPHY.body,
    color: colors.black,
  },
  pillCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  otherInputWrap: {
    marginTop: SPACING.lg,
  },
  residencyQuestion: {
    ...TYPOGRAPHY.label,
    color: colors.textSecondary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  inlineErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    marginTop: 6,
    marginLeft: 6,
  },
  editActionGroup: {
    marginTop: SPACING.xl,
    gap: SPACING.sm,
  },
});
