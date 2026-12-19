import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {FileText} from 'lucide-react-native';
import React from 'react';
import {StatusBar, StyleSheet, Text, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AmbientSurface} from '../components/AmbientSurface';
import {HeroFloatDepth} from '../components/MotionPrimitives';
import {PrimaryButton} from '../components/PrimaryButton';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {StackHeader, useHeaderMetrics} from '../components/ScreenHeaderBar';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  staggeredEntry,
  zoomPopEntry,
} from '../theme/theme';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Report'>;

export function ReportScreen({navigation}: Props) {
  const {patient} = useApp();
  const patientFirstName = resolveFirstName(patient) || 'the patient';
  const {contentTopPadding} = useHeaderMetrics();

  return (
    <View style={styles.safeArea}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry duration={280} translateYStart={6} scaleStart={0.992}>
        <View style={[styles.container, {paddingTop: contentTopPadding}]}>
        <Animated.View entering={staggeredEntry(0)}>
          <AmbientSurface
            backgroundColor={COLORS.tonalNeutral}
            glowColor={COLORS.tonalBlueGlow}
            borderRadius={RADII.squircle}
            style={styles.reportSurface}>
            <HeroFloatDepth amplitude={4} durationMs={3400}>
              <Animated.View entering={zoomPopEntry(0)} style={styles.iconCircle}>
                <FileText size={28} color={COLORS.black} strokeWidth={1.75} />
              </Animated.View>
            </HeroFloatDepth>
            <Text style={styles.title}>Respiratory Report</Text>
            <Text style={styles.description}>
              Detailed weekly AQI exposure summaries, medication adherence, and
              symptom logs for {patientFirstName} will appear here as data is
              recorded.
            </Text>

            <View style={styles.metaList}>
              <Animated.View entering={staggeredEntry(1)} style={styles.metaPill}>
                <Text style={styles.metaRow}>
                  Blood Group: {patient?.bloodGroup || 'Not set'}
                </Text>
              </Animated.View>
              <Animated.View entering={staggeredEntry(2)} style={styles.metaPill}>
                <Text style={styles.metaRow}>
                  Registered Triggers: {patient?.triggers.length ?? 0}
                </Text>
              </Animated.View>
              <Animated.View entering={staggeredEntry(3)} style={styles.metaPill}>
                <Text style={styles.metaRow}>
                  Scheduled Medications: {patient?.medications.length ?? 0}
                </Text>
              </Animated.View>
              <Animated.View entering={staggeredEntry(4)} style={styles.metaPill}>
                <Text style={styles.metaRow}>
                  Primary Location: {patient?.location.city ?? 'Ahmedabad'}
                </Text>
              </Animated.View>
            </View>
          </AmbientSurface>
        </Animated.View>

        <Animated.View entering={staggeredEntry(1)}>
          <PrimaryButton
            title="Back to Dashboard"
            variant="primary"
            onPress={() => navigation.goBack()}
          />
        </Animated.View>
        </View>

      <StackHeader
        title="Health Report"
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
  container: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    justifyContent: 'space-between',
    paddingBottom: SPACING.xxl,
  },
  reportSurface: {
    padding: SPACING.xxl,
    alignItems: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.screenHeader,
    marginBottom: SPACING.sm,
    textAlign: 'center',
  },
  description: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.xl,
  },
  metaList: {
    width: '100%',
    gap: SPACING.sm,
  },
  metaPill: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  metaRow: {
    ...TYPOGRAPHY.label,
    color: COLORS.black,
  },
});
