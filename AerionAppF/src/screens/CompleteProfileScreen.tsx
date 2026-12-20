import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {ArrowLeft, Check} from 'lucide-react-native';
import React, {useRef, useState} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {AppLogo} from '../components/AppLogo';
import {BrandWordmark} from '../components/BrandWordmark';
import {BloodGroupSelector} from '../components/BloodGroupSelector';
import {TriggerPillChip} from '../components/CheckboxRow';
import {FormInput} from '../components/FormInput';
import {LocationSelector} from '../components/LocationSelector';
import {
  HeroFloatDepth,
  PopBadge,
  ValidationShakeView,
} from '../components/MotionPrimitives';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StepProgressBar} from '../components/StepProgressBar';
import {useApp} from '../context/AppContext';
import {DEMO_DEFAULT_LOCATION, RESPIRATORY_TRIGGERS} from '../data/constants';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TRANSITION_MOTION,
  TYPOGRAPHY,
  fluidLayout,
  smoothFadeIn,
  smoothFadeOut,
  stepSlideEntry,
  zoomPopEntry,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import type {LocationData} from '../types/models';

type Props = NativeStackScreenProps<RootStackParamList, 'CompleteProfile'>;

interface OnboardingErrors {
  triggers?: string;
  otherTrigger?: string;
  location?: string;
  bloodGroup?: string;
  general?: string;
}

export function CompleteProfileScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, detectedLocation, submitOnboarding} = useApp();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(SPACING.xxxl);
  const scrollViewRef = useRef<ScrollView>(null);

  const [step, setStep] = useState(0);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const hasSwitchedStepRef = useRef(false);
  const [selectedTriggers, setSelectedTriggers] = useState<string[]>(
    patient?.triggers ?? [],
  );
  const [otherTrigger, setOtherTrigger] = useState(patient?.otherTrigger ?? '');
  const [bloodGroup, setBloodGroup] = useState<string>(
    patient?.bloodGroup ?? '',
  );
  const [location, setLocation] = useState<LocationData>(
    detectedLocation ?? patient?.location ?? {...DEMO_DEFAULT_LOCATION},
  );
  const [isResidencySame, setIsResidencySame] = useState<boolean>(
    patient?.isResidencySameAsCurrent ?? true,
  );
  const [errors, setErrors] = useState<OnboardingErrors>({});
  const [saving, setSaving] = useState(false);

  const toggleTrigger = (trigger: string) => {
    setSelectedTriggers(prev =>
      prev.includes(trigger)
        ? prev.filter(item => item !== trigger)
        : [...prev, trigger],
    );
    setErrors(prev => ({...prev, triggers: undefined}));
  };

  const hasOtherSelected = selectedTriggers.includes('Other');

  const goToStep = (nextStep: number, direction: 1 | -1) => {
    hasSwitchedStepRef.current = true;
    setStepDirection(direction);
    setStep(nextStep);
    scrollViewRef.current?.scrollTo({y: 0, animated: true});
  };

  const handleNext = () => {
    if (step === 0) {
      const nextErr: OnboardingErrors = {};
      if (selectedTriggers.length === 0) {
        nextErr.triggers = 'Please select at least one trigger.';
      }
      if (hasOtherSelected && !otherTrigger.trim()) {
        nextErr.otherTrigger = 'Please describe your custom trigger.';
      }
      if (Object.keys(nextErr).length > 0) {
        setErrors(nextErr);
        return;
      }
    }

    if (step === 1) {
      if (
        !location.country.trim() ||
        !location.state.trim() ||
        !location.city.trim()
      ) {
        setErrors({location: 'Please select Country, State, and City.'});
        return;
      }
    }

    setErrors({});
    goToStep(Math.min(3, step + 1), 1);
  };

  const handleBack = () => {
    if (step === 0) {
      return;
    }
    setErrors({});
    goToStep(Math.max(0, step - 1), -1);
  };

  const handleResidencyChoice = (choice: boolean) => {
    setIsResidencySame(choice);
    setErrors({});
    goToStep(3, 1);
  };

  const handleSave = async () => {
    if (saving) {
      return;
    }
    if (!bloodGroup) {
      setErrors({bloodGroup: 'Please select your Blood Group.'});
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await submitOnboarding({
        triggers: selectedTriggers,
        otherTrigger: hasOtherSelected ? otherTrigger.trim() : '',
        bloodGroup,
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
      navigation.reset({
        index: 0,
        routes: [{name: 'Home'}],
      });
    } catch (err) {
      setErrors({
        general:
          err instanceof Error ? err.message : 'Unable to save onboarding.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.white} />
      <AmbientCanvasBackground />
      <ScreenTransitionEntry
        duration={TRANSITION_MOTION.screenInDurationMs}
        translateYStart={8}
        scaleStart={0.99}>
        <KeyboardAvoidingView
          style={styles.flex}
          onLayout={onKeyboardContainerLayout}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={[
              styles.scrollContent,
              {paddingBottom: contentBottomPadding},
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.headerBlock}>
              <View style={styles.progressRow}>
                <StepProgressBar totalSteps={4} currentStep={step} />
                <Text style={styles.stepCounter}>Step {step + 1} of 4</Text>
              </View>

              <Text style={styles.pageTitle}>Complete Your Profile</Text>
              <View style={styles.inlineBrandRow}>
                <HeroFloatDepth amplitude={2.5} durationMs={3400}>
                  <AppLogo
                    size={32}
                    borderWidth={1.5}
                    borderColor={colors.primaryAccent}
                  />
                </HeroFloatDepth>
                <BrandWordmark
                  inline
                  size={29}
                  lineHeight={34}
                  strokeWeight={0.7}
                />
              </View>
            </View>

            <Animated.View
              key={step}
              entering={
                hasSwitchedStepRef.current
                  ? stepSlideEntry(stepDirection)
                  : undefined
              }
              style={styles.stageBody}>
              {step === 0 ? (
                <Animated.View
                  layout={fluidLayout}
                  style={styles.questionBlock}
                  testID="onboarding-step-0">
                  <Text style={styles.questionTitle}>1. Your Triggers?</Text>
                  <Text style={styles.questionHelper}>
                    Tap everything that can trigger asthma or breathing
                    discomfort.
                  </Text>

                  <View style={styles.pillCloud}>
                    {RESPIRATORY_TRIGGERS.map(trigger => (
                      <TriggerPillChip
                        key={trigger}
                        label={trigger}
                        selected={selectedTriggers.includes(trigger)}
                        onPress={() => toggleTrigger(trigger)}
                        testID={`trigger-checkbox-${trigger}`}
                      />
                    ))}
                  </View>

                  <ValidationShakeView triggerKey={errors.triggers}>
                    {errors.triggers ? (
                      <Animated.Text
                        entering={smoothFadeIn}
                        exiting={smoothFadeOut}
                        style={styles.inlineErrorText}
                        testID="onboarding-error">
                        {errors.triggers}
                      </Animated.Text>
                    ) : null}
                  </ValidationShakeView>

                  {hasOtherSelected ? (
                    <Animated.View
                      entering={smoothFadeIn}
                      exiting={smoothFadeOut}
                      layout={fluidLayout}
                      style={styles.otherInputWrap}>
                      <FormInput
                        label="Custom Trigger"
                        placeholder="Type your custom trigger (e.g. Perfumes)"
                        value={otherTrigger}
                        onChangeText={v => {
                          setOtherTrigger(v);
                          setErrors(prev => ({
                            ...prev,
                            otherTrigger: undefined,
                          }));
                        }}
                        error={errors.otherTrigger}
                        testID="other-trigger-input"
                      />
                    </Animated.View>
                  ) : null}
                </Animated.View>
              ) : null}

              {step === 1 ? (
                <View style={styles.questionBlock} testID="onboarding-step-1">
                  <Text style={styles.questionTitle}>
                    2. Country, State, City
                  </Text>
                  <Text style={styles.questionHelper}>
                    Your selected Country, State, and City are used to show
                    local air quality for you and your caregivers.
                  </Text>
                  <LocationSelector
                    value={location}
                    includeAqiStations={false}
                    onChange={next => {
                      setLocation(next);
                      setErrors(prev => ({...prev, location: undefined}));
                    }}
                  />
                  <ValidationShakeView triggerKey={errors.location}>
                    {errors.location ? (
                      <Animated.Text
                        entering={smoothFadeIn}
                        exiting={smoothFadeOut}
                        style={styles.inlineErrorText}>
                        {errors.location}
                      </Animated.Text>
                    ) : null}
                  </ValidationShakeView>
                </View>
              ) : null}

              {step === 2 ? (
                <View style={styles.questionBlock} testID="onboarding-step-2">
                  <Text style={styles.questionTitle}>
                    3. Location of residency — is it the same as where you live
                    right now?
                  </Text>
                  <Text style={styles.questionHelper}>
                    Tap an option to continue seamlessly.
                  </Text>

                  <View style={styles.choiceStack}>
                    <AnimatedPressable
                      preventDoubleTap
                      onPress={() => handleResidencyChoice(true)}
                      style={[
                        styles.choiceCard,
                        isResidencySame && styles.choiceCardSelected,
                      ]}
                      accessibilityRole="button"
                      testID="residency-yes">
                      <View style={styles.choiceTextCol}>
                        <Text style={styles.choiceTitle}>Yes</Text>
                        <Text style={styles.choiceSub}>
                          I permanently live at this selected location
                        </Text>
                      </View>
                      <PopBadge activeKey={isResidencySame}>
                        <View
                          style={[
                            styles.choiceCheck,
                            isResidencySame && styles.choiceCheckActive,
                          ]}>
                          {isResidencySame ? (
                            <Animated.View entering={zoomPopEntry(0)}>
                              <Check size={14} color={isDark ? '#1A1D21' : colors.white} />
                            </Animated.View>
                          ) : null}
                        </View>
                      </PopBadge>
                    </AnimatedPressable>

                    <AnimatedPressable
                      preventDoubleTap
                      onPress={() => handleResidencyChoice(false)}
                      style={[
                        styles.choiceCard,
                        !isResidencySame && styles.choiceCardSelected,
                      ]}
                      accessibilityRole="button"
                      testID="residency-no">
                      <View style={styles.choiceTextCol}>
                        <Text style={styles.choiceTitle}>No</Text>
                        <Text style={styles.choiceSub}>
                          My permanent home residency is in another city
                        </Text>
                      </View>
                      <PopBadge activeKey={!isResidencySame}>
                        <View
                          style={[
                            styles.choiceCheck,
                            !isResidencySame && styles.choiceCheckActive,
                          ]}>
                          {!isResidencySame ? (
                            <Animated.View entering={zoomPopEntry(0)}>
                              <Check size={14} color={isDark ? '#1A1D21' : colors.white} />
                            </Animated.View>
                          ) : null}
                        </View>
                      </PopBadge>
                    </AnimatedPressable>
                  </View>
                </View>
              ) : null}

              {step === 3 ? (
                <View style={styles.questionBlock} testID="onboarding-step-3">
                  <Text style={styles.questionTitle}>4. Blood Group</Text>
                  <Text style={styles.questionHelper}>
                    Select one blood group for emergency records.
                  </Text>
                  <BloodGroupSelector
                    value={bloodGroup}
                    onChange={bg => {
                      setBloodGroup(bg);
                      setErrors(prev => ({...prev, bloodGroup: undefined}));
                    }}
                  />
                  <ValidationShakeView triggerKey={errors.bloodGroup}>
                    {errors.bloodGroup ? (
                      <Animated.Text
                        entering={smoothFadeIn}
                        exiting={smoothFadeOut}
                        style={styles.inlineErrorText}>
                        {errors.bloodGroup}
                      </Animated.Text>
                    ) : null}
                  </ValidationShakeView>
                </View>
              ) : null}

              <ValidationShakeView triggerKey={errors.general}>
                {errors.general ? (
                  <Animated.Text
                    entering={smoothFadeIn}
                    exiting={smoothFadeOut}
                    style={styles.inlineErrorText}>
                    {errors.general}
                  </Animated.Text>
                ) : null}
              </ValidationShakeView>

              <View style={styles.navActionsRow}>
                {step > 0 ? (
                  <AnimatedPressable
                    disabled={saving}
                    preventDoubleTap
                    onPress={handleBack}
                    style={styles.backPill}
                    testID="onboarding-back-btn">
                    <ArrowLeft size={16} color={colors.black} />
                    <Text style={styles.backText}>Back</Text>
                  </AnimatedPressable>
                ) : null}

                {step < 2 ? (
                  <PrimaryButton
                    title="Next"
                    variant="primary"
                    onPress={handleNext}
                    style={styles.flexAction}
                    testID="onboarding-next-btn"
                  />
                ) : step === 3 ? (
                  <PrimaryButton
                    title="Save & Continue"
                    variant="primary"
                    loading={saving}
                    onPress={handleSave}
                    style={styles.flexAction}
                    testID="onboarding-save-btn"
                  />
                ) : null}
              </View>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </ScreenTransitionEntry>
    </SafeAreaView>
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
    paddingTop:
      Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 0) + SPACING.xl
        : SPACING.lg,
    paddingBottom: SPACING.xxxl,
  },
  headerBlock: {
    marginBottom: SPACING.xxl,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  stepCounter: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
  },
  pageTitle: {
    ...TYPOGRAPHY.heroDisplay,
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 36,
  },
  inlineBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    marginTop: SPACING.sm + 2,
  },
  stageBody: {
    flex: 1,
  },
  questionBlock: {
    marginBottom: SPACING.xl,
  },
  questionTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 26,
    marginBottom: SPACING.xs,
  },
  questionHelper: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
    marginBottom: SPACING.lg,
  },
  pillCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  otherInputWrap: {
    marginTop: SPACING.lg,
  },
  choiceStack: {
    gap: SPACING.md,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tonalNeutral,
    borderRadius: RADII.squircle,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.xl,
  },
  choiceCardSelected: {
    backgroundColor: colors.tonalBlue,
  },
  choiceTextCol: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  choiceTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
    marginBottom: 3,
  },
  choiceSub: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
  },
  choiceCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceCheckActive: {
    backgroundColor: colors.black,
  },
  inlineErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: colors.errorRed,
    marginTop: 8,
    marginLeft: 6,
  },
  navActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginTop: SPACING.md,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 54,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
  },
  backText: {
    ...TYPOGRAPHY.primaryButton,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  flexAction: {
    flex: 1,
  },
});
