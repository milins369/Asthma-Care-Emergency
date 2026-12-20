import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from '@react-navigation/native-stack';
import React, {useMemo} from 'react';
import {AboutUsScreen} from '../screens/AboutUsScreen';
import {AiVoiceCallScreen} from '../screens/AiVoiceCallScreen';
import {BreathworkScreen} from '../screens/BreathworkScreen';
import {CheckInhalerScreen} from '../screens/CheckInhalerScreen';
import {CaretakerHomeScreen} from '../screens/CaretakerHomeScreen';
import {CaretakerLoginScreen} from '../screens/CaretakerLoginScreen';
import {CaretakerProfileScreen} from '../screens/CaretakerProfileScreen';
import {CaretakersScreen} from '../screens/CaretakersScreen';
import {CompleteProfileScreen} from '../screens/CompleteProfileScreen';
import {FaqChatScreen} from '../screens/FaqChatScreen';
import {HomeScreen} from '../screens/HomeScreen';
import {MedicationsScreen} from '../screens/MedicationsScreen';
import {PatientAuthHubScreen} from '../screens/PatientAuthHubScreen';
import {PatientDetailScreen} from '../screens/PatientDetailScreen';
import {PatientLoginScreen} from '../screens/PatientLoginScreen';
import {PatientSignUpScreen} from '../screens/PatientSignUpScreen';
import {PlaceholderTabScreen} from '../screens/PlaceholderTabScreen';
import {ProfileScreen} from '../screens/ProfileScreen';
import {ReportScreen} from '../screens/ReportScreen';
import {SplashRoleScreen} from '../screens/SplashRoleScreen';
import {WearableScreen} from '../screens/WearableScreen';
import {useTheme} from '../theme/ThemeContext';
import {TRANSITION_MOTION} from '../theme/theme';
import type {RootStackParamList} from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

const PILL_SCREEN_OPTIONS: NativeStackNavigationOptions = {
  animation: 'fade',
  animationDuration: 180,
};

const ROOT_FADE_SCREEN_OPTIONS: NativeStackNavigationOptions = {
  ...PILL_SCREEN_OPTIONS,
  gestureEnabled: false,
};

const ROOT_ENTRY_OPTIONS: NativeStackNavigationOptions = {
  animation: 'fade',
  animationDuration: 220,
  gestureEnabled: false,
};

export const LAST_ROUTE_STORAGE_KEY = '@aerion:last_route_v1';
export const LAST_ACTIVE_STORAGE_KEY = '@aerion:last_active_at_ms_v1';

const NON_CACHEABLE_ROUTES = new Set<string>([
  'SplashRole',
  'PatientAuthHub',
  'PatientSignUp',
  'PatientLogin',
  'CaretakerLogin',
]);

export function AppNavigator() {
  const {isDark, colors} = useTheme();
  const navTheme = useMemo(
    () =>
      isDark
        ? {
            ...DarkTheme,
            colors: {
              ...DarkTheme.colors,
              background: colors.canvas,
              card: colors.surface1,
              text: colors.textPrimary,
              border: colors.hairline,
              primary: colors.primaryAccent,
            },
          }
        : {
            ...DefaultTheme,
            colors: {
              ...DefaultTheme.colors,
              background: colors.canvas,
              card: colors.surface2,
              text: colors.textPrimary,
              border: colors.hairline,
              primary: colors.primaryAccent,
            },
          },
    [isDark, colors],
  );

  return (
    <NavigationContainer
      theme={navTheme}
      onStateChange={state => {
        const route = state?.routes?.[state.index ?? 0];
        if (route?.name && !NON_CACHEABLE_ROUTES.has(route.name)) {
          AsyncStorage.setItem(LAST_ROUTE_STORAGE_KEY, route.name).catch(
            () => {},
          );
          AsyncStorage.setItem(
            LAST_ACTIVE_STORAGE_KEY,
            String(Date.now()),
          ).catch(() => {});
        }
      }}>
      <Stack.Navigator
        initialRouteName="SplashRole"
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          animationDuration: 120,
          animationTypeForReplace: 'pop',
          gestureEnabled: false,
          freezeOnBlur: false,
          contentStyle: {backgroundColor: colors.canvas},
        }}>
        <Stack.Screen
          name="SplashRole"
          component={SplashRoleScreen}
          options={ROOT_FADE_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="PatientAuthHub"
          component={PatientAuthHubScreen}
        />
        <Stack.Screen name="PatientSignUp" component={PatientSignUpScreen} />
        <Stack.Screen name="PatientLogin" component={PatientLoginScreen} />
        <Stack.Screen
          name="CaretakerLogin"
          component={CaretakerLoginScreen}
        />
        <Stack.Screen
          name="CompleteProfile"
          component={CompleteProfileScreen}
          options={ROOT_ENTRY_OPTIONS}
        />
        <Stack.Screen
          name="Home"
          component={HomeScreen}
          options={ROOT_ENTRY_OPTIONS}
        />
        <Stack.Screen
          name="CaretakerHome"
          component={CaretakerHomeScreen}
          options={ROOT_ENTRY_OPTIONS}
        />
        <Stack.Screen name="Report" component={ReportScreen} />
        <Stack.Screen
          name="Medications"
          component={MedicationsScreen}
          options={PILL_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="PlaceholderTab"
          component={PlaceholderTabScreen}
          options={PILL_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="Wearable"
          component={WearableScreen}
          options={PILL_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="CheckInhaler"
          component={CheckInhalerScreen}
          options={PILL_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="Breathwork"
          component={BreathworkScreen}
          options={PILL_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="FaqChat"
          component={FaqChatScreen}
          options={PILL_SCREEN_OPTIONS}
        />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="Caretakers" component={CaretakersScreen} />
        <Stack.Screen name="AiVoiceCall" component={AiVoiceCallScreen} />
        <Stack.Screen
          name="CaretakerProfile"
          component={CaretakerProfileScreen}
        />
        <Stack.Screen name="PatientDetail" component={PatientDetailScreen} />
        <Stack.Screen name="AboutUs" component={AboutUsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
