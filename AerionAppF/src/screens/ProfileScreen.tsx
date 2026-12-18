import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Calendar, Edit3, Users} from 'lucide-react-native';
import React, {useRef, useState} from 'react';
import {
  Animated as RNAnimated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {AerionDatePickerModal} from '../components/AerionDatePickerModal';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {BloodGroupSelector} from '../components/BloodGroupSelector';
import {CheckboxRow, TriggerPillChip} from '../components/CheckboxRow';
import {ForgotPasswordModal} from '../components/ForgotPasswordModal';
import {FormInput} from '../components/FormInput';
import {LocationSelector} from '../components/LocationSelector';
import {
  NameFieldsGroup,
  type NameFieldsErrorMap,
} from '../components/NameFieldsGroup';
import {PasswordConfirmModal} from '../components/PasswordConfirmModal';
import {PrimaryButton} from '../components/PrimaryButton';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import {
  DEMO_DEFAULT_LOCATION,
  RESPIRATORY_TRIGGERS,
} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {
  checkPhoneAvailableForSignup,
  hasPasswordAuthProvider,
} from '../services/firebase';
import {
  COLORS,
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
  fluidLayout,
  smoothFadeIn,
  staggeredEntry,
} from '../theme/theme';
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
  const {patient, updateProfile, isFirebaseLive} = useApp();
  const {contentTopPadding} = useHeaderMetrics();

  const [isEditing, setIsEditing] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);
  const navTransition = useScreenTransition({scrollRef: scrollViewRef});
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition({
    scrollRef: scrollViewRef,
    subStageOnly: true,
  });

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
  const [otherTrigger, setOtherTrigger] = useState(
    patient?.otherTrigger ?? '',
  );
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

  const handleStartEdit = () => {
    if (isTransitioning) {
      return;
    }
    triggerExitThen(
      () => {
        syncDraftFromPatient();
        setSavedBanner(false);
        setIsEditing(true);
      },
      {playEntryAfter: true},
    );
  };

  const handleCancelEdit = () => {
    if (isTransitioning) {
      return;
    }
    triggerExitThen(
      () => {
        syncDraftFromPatient();
        setIsEditing(false);
      },
      {playEntryAfter: true},
    );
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
        },
        isResidencySameAsCurrent: isResidencySame,
      });
      setActiveModal('none');
      setSavedBanner(true);
      triggerExitThen(
        () => {
          setIsEditing(false);
        },
        {playEntryAfter: true},
      );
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
      email.trim().toLowerCase() !== (patient?.email ?? '').trim().toLowerCase() ||
      normalizeDobToIso(dob) !== normalizeDobToIso(patient?.dob ?? '') ||
      bloodGroup !== (patient?.bloodGroup ?? '') ||
      sortedTriggers(triggers) !== sortedTriggers(patient?.triggers) ||
      nextOtherTrigger !== (patient?.otherTrigger ?? '').trim() ||
      location.country.trim() !== (origLocation.country ?? '').trim() ||
      location.state.trim() !== (origLocation.state ?? '').trim() ||
      location.city.trim() !== (origLocation.city ?? '').trim() ||
      isResidencySame !== (patient?.isResidencySameAsCurrent ?? true);

    if (!hasProfileChanges) {
      setErrors({});
      triggerExitThen(
        () => {
          setIsEditing(false);
        },
        {playEntryAfter: true},
      );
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
  const activeResidency =
    patient?.isResidencySameAsCurrent ?? isResidencySame;

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionStage
        stageStyle={navTransition.stageStyle}
        isTransitioning={navTransition.isTransitioning}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={[
              styles.scrollContent,
              {paddingTop: contentTopPadding},
            ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Ambient Caretaker Link Codes Banner */}
          <Animated.View entering={staggeredEntry(0)}>
            <AmbientSurface
              backgroundColor={COLORS.tonalBlue}
              glowColor={COLORS.tonalBlueGlow}
              borderRadius={RADII.squircle}
              style={styles.uidSurface}>
              <View style={styles.uidLeft}>
                <Text style={styles.uidLabel}>Caregiver Access</Text>
                <Text style={styles.caretakerBannerTitle}>
                  {patient?.caretakers?.length
                    ? `${patient.caretakers.length} Caretaker${patient.caretakers.length > 1 ? 's' : ''} Linked`
                    : 'No Caretakers Linked'}
                </Text>
                <Text style={styles.uidHelper}>
                  {patient?.caretakers?.length
                    ? 'Each caretaker gets their own unique Patient Link Code in Caretakers.'
                    : 'Adding a caretaker is optional (0 to 4).'}
                </Text>
              </View>

              <AnimatedPressable
                onPress={() =>
                  navTransition.triggerExitThen(() =>
                    navigation.navigate('Caretakers'),
                  )
                }
                transitionRole="screen"
                style={styles.copyBtn}
                testID="profile-manage-caretakers-btn"
                accessibilityRole="button"
                accessibilityLabel="Manage caretakers and link codes">
                <Users size={15} color={COLORS.black} />
                <Text style={styles.copyBtnText}>Manage</Text>
              </AnimatedPressable>
            </AmbientSurface>
          </Animated.View>

          {savedBanner ? (
            <Animated.View
              entering={smoothFadeIn}
              style={styles.successBanner}
              testID="profile-saved-banner">
              <Text style={styles.successText}>
                Profile changes saved to Firestore.
              </Text>
            </Animated.View>
          ) : null}

          <RNAnimated.View
            pointerEvents={isTransitioning ? 'none' : 'auto'}
            style={stageStyle}>
            {!isEditing ? (
              /* VIEW-ONLY SUMMARY MODE (Default) */
              <View testID="profile-view-mode">
              <AmbientSurface
                backgroundColor={COLORS.tonalNeutral}
                borderRadius={RADII.squircle}
                style={styles.viewSectionSurface}>
                <Text style={styles.sectionTitle}>Personal Details</Text>
                {renderViewField('First Name', displayName.firstName || firstName)}
                {renderViewField(
                  'Middle Name',
                  displayName.middleName || 'Not provided',
                )}
                {renderViewField(
                  'Last Name',
                  (displayName.lastName || lastName) || 'Not provided',
                )}
                {renderViewField('Phone Number', patient?.phone ?? phone)}
                {renderViewField('Email', patient?.email ?? email)}
                {renderViewField(
                  'Date of Birth',
                  (patient?.dob ?? dob)
                    ? formatDisplayDate(patient?.dob ?? dob)
                    : '',
                  true,
                )}
              </AmbientSurface>

              <AmbientSurface
                backgroundColor={COLORS.tonalNeutral}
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
                    <Text style={styles.selectedValueText}>
                      {activeBloodGroup || 'Not selected'}
                    </Text>
                  </View>
                </View>
              </AmbientSurface>

              <AmbientSurface
                backgroundColor={COLORS.tonalNeutral}
                borderRadius={RADII.squircle}
                style={styles.viewSectionSurface}>
                <Text style={styles.sectionTitle}>Respiratory Triggers</Text>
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
                backgroundColor={COLORS.tonalNeutral}
                borderRadius={RADII.squircle}
                style={styles.viewSectionSurface}>
                <Text style={styles.sectionTitle}>Location & Residency</Text>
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
                <Text style={styles.dobLabel}>Date of Birth (YYYY-MM-DD)</Text>
                <AnimatedPressable
                  onPress={() => setShowDobPicker(true)}
                  transitionRole="popup"
                  style={styles.dobPill}>
                  <Text style={styles.dobValue}>
                    {dob ? formatDisplayDate(dob) : 'YYYY-MM-DD'}
                  </Text>
                  <Calendar size={18} color={COLORS.textSecondary} />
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
                      setErrors(prev => ({...prev, otherTrigger: undefined}));
                    }}
                    error={errors.otherTrigger}
                    placeholder="Specify custom trigger"
                  />
                </Animated.View>
              ) : null}

              <View style={styles.hairline} />

              <Text style={styles.sectionTitle}>Residency & Location</Text>
              <Text style={styles.residencyQuestion}>
                Saving updates stores your Country, State, and City in Firebase
                so caretakers can view your area. Automatic live location checks
                on Home are never stored in Firebase.
              </Text>
              <LocationSelector
                value={location}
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
                Location of residency — is it the same as where you live right
                now?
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
          </RNAnimated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <StackHeader
        title="Your Profile"
        onBack={() => navTransition.triggerExitThen(() => navigation.goBack())}
        rightElement={
          !isEditing ? (
            <AnimatedPressable
              onPress={handleStartEdit}
              style={styles.headerEditPill}
              testID="profile-header-edit-btn">
              <Edit3 size={14} color={COLORS.black} />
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
      </ScreenTransitionStage>

      <AerionDatePickerModal
        visible={showDobPicker}
        value={initialDobDate}
        title="Date of Birth"
        minimumDate={new Date(1910, 0, 1)}
        maximumDate={new Date()}
        onConfirm={handleConfirmDob}
        onClose={() => setShowDobPicker(false)}
      />

      <PasswordConfirmModal
        visible={activeModal === 'password-confirm'}
        hasPasswordProvider={!isFirebaseLive || hasPasswordAuthProvider()}
        onConfirmed={() => performProfileSave()}
        onForgotPassword={() => setActiveModal('forgot-password')}
        onClose={() => setActiveModal('none')}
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
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  headerEditPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryAccent,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  headerEditText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13,
    color: COLORS.black,
  },
  headerCancelPill: {
    backgroundColor: COLORS.tonalNeutral,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  headerCancelText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13,
    color: COLORS.black,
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
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  caretakerBannerTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 21,
    marginVertical: 3,
  },
  uidHelper: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 1,
  },
  copyBtnText: {
    ...TYPOGRAPHY.label,
    color: COLORS.black,
  },
  successBanner: {
    backgroundColor: COLORS.tonalBlue,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  successText: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
  },
  viewSectionSurface: {
    padding: SPACING.xl,
    marginBottom: SPACING.lg,
  },
  viewFieldRow: {
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.hairline,
  },
  viewFieldRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  viewFieldLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  viewFieldValue: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
  },
  selectedPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectedValuePill: {
    backgroundColor: COLORS.primaryAccent,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  emptyValuePill: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  selectedValueText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
  },
  emptyValueNote: {
    ...TYPOGRAPHY.body,
    color: COLORS.textMuted,
  },
  editBottomBtn: {
    marginTop: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.sectionTitle,
    marginBottom: SPACING.md,
  },
  hairline: {
    height: 1,
    backgroundColor: COLORS.hairline,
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
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.tonalNeutral,
  },
  dobValue: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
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
    color: COLORS.textSecondary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  inlineErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.errorRed,
    marginTop: 6,
    marginLeft: 6,
  },
  editActionGroup: {
    marginTop: SPACING.xl,
    gap: SPACING.sm,
  },
});
