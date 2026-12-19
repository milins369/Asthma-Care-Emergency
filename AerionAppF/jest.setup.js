/* eslint-env jest */

jest.mock('firebase/app', () => ({
  __esModule: true,
  initializeApp: jest.fn(() => ({name: '[DEFAULT]'})),
  getApps: jest.fn(() => []),
  getApp: jest.fn(() => ({name: '[DEFAULT]'})),
}));

jest.mock('firebase/auth', () => ({
  __esModule: true,
  getAuth: jest.fn(() => ({currentUser: null})),
  initializeAuth: jest.fn(() => ({currentUser: null})),
  GoogleAuthProvider: {
    credential: jest.fn(() => ({providerId: 'google.com'})),
  },
  createUserWithEmailAndPassword: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signInWithCredential: jest.fn(),
  signInAnonymously: jest.fn(),
  signOut: jest.fn(),
}));

jest.mock('firebase/firestore', () => ({
  __esModule: true,
  getFirestore: jest.fn(() => ({})),
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
  onSnapshot: jest.fn(() => () => {}),
}));

jest.mock('react-native-svg', () => {
  const React = require('react');
  const {View} = require('react-native');
  const MockSvg = ({children, ...props}) =>
    React.createElement(View, props, children);
  return {
    __esModule: true,
    default: MockSvg,
    Svg: MockSvg,
    Path: MockSvg,
    Circle: MockSvg,
    Rect: MockSvg,
    Defs: MockSvg,
    LinearGradient: MockSvg,
    RadialGradient: MockSvg,
    Stop: MockSvg,
    Line: MockSvg,
    Polygon: MockSvg,
    Polyline: MockSvg,
    G: MockSvg,
  };
});

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('react-native-screens', () => {
  const React = require('react');
  const {View} = require('react-native');
  const Passthrough = ({children, ...props}) =>
    React.createElement(View, props, children);
  return {
    __esModule: true,
    enableScreens: jest.fn(),
    screensEnabled: jest.fn(() => true),
    ScreenContainer: Passthrough,
    Screen: Passthrough,
    NativeScreen: Passthrough,
    NativeScreenContainer: Passthrough,
    ScreenStack: Passthrough,
    ScreenStackItem: Passthrough,
    ScreenContentWrapper: Passthrough,
    ScreenStackHeaderConfig: Passthrough,
    ScreenStackHeaderSubview: Passthrough,
    ScreenStackHeaderBackButtonImage: Passthrough,
    ScreenStackHeaderCenterView: Passthrough,
    ScreenStackHeaderLeftView: Passthrough,
    ScreenStackHeaderRightView: Passthrough,
    ScreenStackHeaderSearchBarView: Passthrough,
    FullWindowOverlay: Passthrough,
    compatibilityFlags: {},
  };
});

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const {View} = require('react-native');
  const createChainableGesture = () => {
    const chain = {
      onBegin: () => chain,
      onStart: () => chain,
      onUpdate: () => chain,
      onEnd: () => chain,
      onFinalize: () => chain,
      enabled: () => chain,
    };
    return chain;
  };
  return {
    __esModule: true,
    GestureHandlerRootView: ({children, style}) =>
      React.createElement(View, {style}, children),
    GestureDetector: ({children}) => children,
    Gesture: {
      Pan: () => createChainableGesture(),
      Tap: () => createChainableGesture(),
    },
    Directions: {},
    State: {},
  };
});

jest.mock('react-native-reanimated', () => {
  const Reanimated = require('react-native-reanimated/mock');
  Reanimated.default.call = () => {};
  return {
    ...Reanimated,
    interpolateColor: jest.fn((_value, _input, output) => output[0]),
  };
});

jest.mock('@notifee/react-native', () =>
  require('@notifee/react-native/jest-mock'),
);

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async key => (key in store ? store[key] : null)),
      setItem: jest.fn(async (key, value) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async key => {
        delete store[key];
      }),
      clear: jest.fn(async () => {
        Object.keys(store).forEach(k => delete store[k]);
      }),
    },
  };
});

jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: {
    setString: jest.fn(),
    getString: jest.fn(async () => ''),
  },
}));

jest.mock('react-native-haptic-feedback', () => ({
  __esModule: true,
  default: {
    trigger: jest.fn(),
  },
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  __esModule: true,
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({type: 'cancelled', data: null})),
    signOut: jest.fn(async () => null),
  },
  isSuccessResponse: jest.fn(r => r?.type === 'success'),
  isCancelledResponse: jest.fn(r => r?.type === 'cancelled'),
  isErrorWithCode: jest.fn(() => false),
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
}));

jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const {View} = require('react-native');
  return {
    __esModule: true,
    default: props => React.createElement(View, props),
  };
});
