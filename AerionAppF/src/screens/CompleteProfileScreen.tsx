import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {ArrowLeft, Check} from 'lucide-react-native';
import React, {useRef, useState} from 'react';
import {
  Animated as RNAnimated,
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
import {PrimaryButton} from '../components/PrimaryButton';
import {
  ScreenTransitionStage,
  StepProgressBar,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import {
  DEMO_DEFAULT_LOCATION,
  RESPIRATORY_TRIGGERS,
} from '../data/constants';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
  fluidLayout,
  smoothFadeIn,
} from '../theme/theme';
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
  const {patient, detectedLocation, submitOnboarding} = useApp();
  const scrollViewRef = useRef<ScrollView>(null);
  const navTransition = useScreenTransition({scrollRef: scrollViewRef});
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition({
    scrollRef: scrollViewRef,
    subStageOnly: true,
  });

  const [step, setStep] = useState(0);
  const [selectedTriggers, setSelectedTriggers] = useState<string[]>(
    patient?.triggers ?? [],
  );
  const [otherTrigger, setOtherTrigger] = useState(
    patient?.otherTrigger ?? '',
  );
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

  const handleNext = () => {
    if (isTransitioning) {
      return;
    }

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
    triggerExitThen(() => setStep(prev => Math.min(3, prev + 1)), {
      playEntryAfter: true,
    });
  };

  const handleBack = () => {
    if (isTransitioning || step === 0) {
      return;
    }
    setErrors({});
    triggerExitThen(() => setStep(prev => Math.max(0, prev - 1)), {
      playEntryAfter: true,
    });
  };

  const handleResidencyChoice = (choice: boolean) => {
    if (isTransitioning) {
      return;
    }
    setIsResidencySame(choice);
    setErrors({});
    triggerExitThen(() => setStep(3), {playEntryAfter: true});
  };

  const handleSave = async () => {
    if (isTransitioning || saving) {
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
        },
        isResidencySameAsCurrent: isResidencySame,
      });
      navTransition.triggerExitThen(() => {
        navigation.reset({
          index: 0,
          routes: [{name: 'Home', params: {fromSplash: true}}],
        });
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
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <AmbientCanvasBackground />
      <ScreenTransitionStage
        stageStyle={navTransition.stageStyle}
        isTransitioning={navTransition.isTransitioning}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.headerBlock}>
              <View style={styles.progressRow}>
                <StepProgressBar totalSteps={4} currentStep={step} />
                <Text style={styles.stepCounter}>Step {step + 1} of 4</Text>
              </View>

              <Text style={styles.pageTitle}>Complete Your Profile</Text>
              <View style={styles.inlineBrandRow}>
                <AppLogo
                  size={32}
                  borderWidth={1.5}
                  borderColor={COLORS.primaryAccent}
                />
                <BrandWordmark
                  inline
                  size={29}
                  lineHeight={34}
                  strokeWeight={0.7}
                />
              </View>
            </View>

            <RNAnimated.View
              pointerEvents={isTransitioning ? 'none' : 'auto'}
              style={[styles.stageBody, stageStyle]}>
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

                  {errors.triggers ? (
                    <Animated.Text
                      entering={smoothFadeIn}
                      style={styles.inlineErrorText}
                      testID="onboarding-error">
                      {errors.triggers}
                    </Animated.Text>
                  ) : null}

                  {hasOtherSelected ? (
                    <Animated.View
                      entering={smoothFadeIn}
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
                    Only your selected Country, State, and City are saved in
                    your protected Firebase profile when you finish setup. Raw
                    GPS coordinates are never stored in Firebase.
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
                      disabled={isTransitioning}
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
                      <View
                        style={[
                          styles.choiceCheck,
                          isResidencySame && styles.choiceCheckActive,
                        ]}>
                        {isResidencySame ? (
                          <Check size={14} color={COLORS.white} />
                        ) : null}
                      </View>
                    </AnimatedPressable>

                    <AnimatedPressable
                      disabled={isTransitioning}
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
                      <View
                        style={[
                          styles.choiceCheck,
                          !isResidencySame && styles.choiceCheckActive,
                        ]}>
                        {!isResidencySame ? (
                          <Check size={14} color={COLORS.white} />
                        ) : null}
                      </View>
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
                  {errors.bloodGroup ? (
                    <Animated.Text
                      entering={smoothFadeIn}
                      style={styles.inlineErrorText}>
                      {errors.bloodGroup}
                    </Animated.Text>
                  ) : null}
                </View>
              ) : null}

              {errors.general ? (
                <Animated.Text
                  entering={smoothFadeIn}
                  style={styles.inlineErrorText}>
                  {errors.general}
                </Animated.Text>
              ) : null}

              <View style={styles.navActionsRow}>
                {step > 0 ? (
                  <AnimatedPressable
                    disabled={isTransitioning || saving}
                    preventDoubleTap
                    transitionRole="screen"
                    onPress={handleBack}
                    style={styles.backPill}
                    testID="onboarding-back-btn">
                    <ArrowLeft size={16} color={COLORS.black} />
                    <Text style={styles.backText}>Back</Text>
                  </AnimatedPressable>
                ) : null}

                {step < 2 ? (
                  <PrimaryButton
                    title="Next"
                    variant="primary"
                    transitionRole="screen"
                    disabled={isTransitioning}
                    onPress={handleNext}
                    style={styles.flexAction}
                    testID="onboarding-next-btn"
                  />
                ) : step === 3 ? (
                  <PrimaryButton
                    title="Save & Continue"
                    variant="primary"
                    transitionRole="screen"
                    loading={saving}
                    disabled={isTransitioning}
                    onPress={handleSave}
                    style={styles.flexAction}
                    testID="onboarding-save-btn"
                  />
                ) : null}
              </View>
            </RNAnimated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </ScreenTransitionStage>
    </SafeAreaView>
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
    color: COLORS.textMuted,
  },
  pageTitle: {
    ...TYPOGRAPHY.heroDisplay,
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
    fontSize: 20,
    lineHeight: 26,
    marginBottom: SPACING.xs,
  },
  questionHelper: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.tonalNeutral,
    borderRadius: RADII.squircle,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.xl,
  },
  choiceCardSelected: {
    backgroundColor: COLORS.tonalBlue,
  },
  choiceTextCol: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  choiceTitle: {
    ...TYPOGRAPHY.sectionTitle,
    marginBottom: 3,
  },
  choiceSub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  choiceCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceCheckActive: {
    backgroundColor: COLORS.black,
  },
  inlineErrorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.errorRed,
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
    backgroundColor: COLORS.tonalNeutral,
  },
  backText: {
    ...TYPOGRAPHY.primaryButton,
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
  },
  flexAction: {
    flex: 1,
  },
});
