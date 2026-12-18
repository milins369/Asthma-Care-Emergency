import type {NativeStackNavigationProp} from '@react-navigation/native-stack';

export type RootStackParamList = {
  SplashRole: {skipAnimation?: boolean} | undefined;
  PatientAuthHub: {fromTransition?: boolean} | undefined;
  PatientSignUp:
    | {
        fromTransition?: boolean;
        googlePrefill?: {
          authUid: string;
          email: string;
          fullName: string;
          firstName?: string;
          middleName?: string;
          lastName?: string;
        };
      }
    | undefined;
  PatientLogin: {fromTransition?: boolean} | undefined;
  CaretakerLogin: {fromTransition?: boolean} | undefined;
  CompleteProfile: {fromSplash?: boolean} | undefined;
  Home: {fromSplash?: boolean; scrollToTopAt?: number} | undefined;
  CaretakerHome: {fromSplash?: boolean; scrollToTopAt?: number} | undefined;
  Report: undefined;
  Medications: undefined;
  PlaceholderTab: {
    tabNumber: 2 | 3 | 4;
    title: string;
    subtitle: string;
  };
  FaqChat: undefined;
  Profile: undefined;
  Caretakers: undefined;
  AiVoiceCall: undefined;
  CaretakerProfile: undefined;
  PatientDetail: undefined;
  AboutUs: undefined;
};

export type RootNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;
