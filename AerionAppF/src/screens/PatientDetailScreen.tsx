import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Lock} from 'lucide-react-native';
import React, {useRef} from 'react';
import {ScrollView, StatusBar, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
} from '../theme/theme';
import {formatDisplayDate, resolveStructuredName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientDetail'>;

export function PatientDetailScreen({navigation}: Props) {
  const {patient, session} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const scrollViewRef = useRef<ScrollView>(null);
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition({
    scrollRef: scrollViewRef,
  });
  const patientName = resolveStructuredName(patient);

  const renderField = (label: string, value: string, isLast?: boolean) => (
    <View style={[styles.fieldRow, isLast && styles.fieldRowLast]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value || 'Not provided'}</Text>
    </View>
  );

  const triggersList = patient?.triggers ?? [];
  const triggersDisplay =
    triggersList.length > 0
      ? triggersList
          .map(t =>
            t === 'Other' && patient?.otherTrigger
              ? `Other (${patient.otherTrigger})`
              : t,
          )
          .join(', ')
      : 'None recorded';

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionStage
        stageStyle={stageStyle}
        isTransitioning={isTransitioning}>
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.scrollContent,
            {paddingTop: contentTopPadding},
          ]}
        showsVerticalScrollIndicator={false}>
        <Animated.View entering={staggeredEntry(0)}>
          <AmbientSurface
            backgroundColor={COLORS.tonalWarm}
            borderRadius={RADII.lg}
            style={styles.readOnlyNotice}>
            <Lock size={16} color={COLORS.black} />
            <Text style={styles.readOnlyText}>
              View-only record. Patient details can only be modified from the
              patient's own account.
            </Text>
          </AmbientSurface>
        </Animated.View>

        <Animated.View entering={staggeredEntry(1)}>
          <AmbientSurface
            backgroundColor={COLORS.tonalBlue}
            glowColor={COLORS.tonalBlueGlow}
            borderRadius={RADII.squircle}
            style={styles.uidSurface}>
            <Text style={styles.uidLabel}>Your Patient Link Code</Text>
            <Text style={styles.uidValue} testID="patient-detail-link-code">
              {session?.caretaker?.linkCode ?? session?.linkCode ?? '------'}
            </Text>
          </AmbientSurface>
        </Animated.View>

        <Animated.View entering={staggeredEntry(2)}>
          <AmbientSurface
            backgroundColor={COLORS.tonalNeutral}
            borderRadius={RADII.squircle}
            style={styles.sectionSurface}>
            <Text style={styles.cardTitle}>Personal & Medical Details</Text>
            {renderField('First Name', patientName.firstName)}
            {renderField('Middle Name', patientName.middleName || 'Not provided')}
            {renderField('Last Name', patientName.lastName || 'Not provided')}
            {renderField('Phone Number', patient?.phone ?? '')}
            {renderField('Email', patient?.email ?? '')}
            {renderField(
              'Date of Birth',
              patient?.dob ? formatDisplayDate(patient.dob) : '',
            )}
            {renderField('Blood Group', patient?.bloodGroup ?? '')}
            {renderField('Triggers', triggersDisplay, true)}
          </AmbientSurface>
        </Animated.View>

        <Animated.View entering={staggeredEntry(3)}>
          <AmbientSurface
            backgroundColor={COLORS.tonalNeutral}
            borderRadius={RADII.squircle}
            style={styles.sectionSurface}>
            <Text style={styles.cardTitle}>Location & Residency</Text>
            {renderField(
              'City, State, Country',
              patient?.location
                ? `${patient.location.city}, ${patient.location.state}, ${patient.location.country}`
                : '',
            )}
            {renderField(
              'Residency Same as Current',
              patient?.isResidencySameAsCurrent ? 'Yes' : 'No',
              true,
            )}
          </AmbientSurface>
        </Animated.View>
        </ScrollView>

        <StackHeader
          title="Patient's Detail"
          onBack={() => triggerExitThen(() => navigation.goBack())}
        />
      </ScreenTransitionStage>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  readOnlyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  readOnlyText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.black,
    flex: 1,
    lineHeight: 19,
  },
  uidSurface: {
    padding: SPACING.xl,
    marginBottom: SPACING.xl,
  },
  uidLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  uidValue: {
    ...TYPOGRAPHY.heroTitle,
    fontSize: 24,
    letterSpacing: 2,
    marginTop: 2,
  },
  sectionSurface: {
    padding: SPACING.xl,
    marginBottom: SPACING.xl,
  },
  cardTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
    marginBottom: SPACING.md,
  },
  fieldRow: {
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.hairline,
  },
  fieldRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  fieldLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  fieldValue: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
  },
});
