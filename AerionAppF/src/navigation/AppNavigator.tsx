import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import React from 'react';
import {AboutUsScreen} from '../screens/AboutUsScreen';
import {AiVoiceCallScreen} from '../screens/AiVoiceCallScreen';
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
import {COLORS} from '../theme/theme';
import type {RootStackParamList} from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="SplashRole"
        screenOptions={{
          headerShown: false,
          animation: 'none',
          contentStyle: {backgroundColor: COLORS.white},
        }}>
        <Stack.Screen name="SplashRole" component={SplashRoleScreen} />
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
        />
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="CaretakerHome" component={CaretakerHomeScreen} />
        <Stack.Screen name="Report" component={ReportScreen} />
        <Stack.Screen name="Medications" component={MedicationsScreen} />
        <Stack.Screen
          name="PlaceholderTab"
          component={PlaceholderTabScreen}
        />
        <Stack.Screen name="FaqChat" component={FaqChatScreen} />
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
