import React from 'react';
import {Keyboard, Platform, StyleSheet, Text, View} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {AqiAdvisoryCard} from '../src/components/AqiAdvisoryCard';
import {CustomBottomBar} from '../src/components/CustomBottomBar';
import {LocationSelector} from '../src/components/LocationSelector';
import {AnimatedPopupModal} from '../src/components/TransitionModal';
import {AppProvider} from '../src/context/AppContext';
import {CREATOR_PROFILES} from '../src/data/constants';
import {useAdaptiveKeyboardPadding} from '../src/hooks/useKeyboardInset';
import {AboutUsScreen} from '../src/screens/AboutUsScreen';
import {CaretakerHomeScreen} from '../src/screens/CaretakerHomeScreen';
import {CaretakerLoginScreen} from '../src/screens/CaretakerLoginScreen';
import {CaretakersScreen} from '../src/screens/CaretakersScreen';
import {PatientSignUpScreen} from '../src/screens/PatientSignUpScreen';
import {SplashRoleScreen} from '../src/screens/SplashRoleScreen';
import {SideDrawer} from '../src/components/SideDrawer';
import {FONT_FAMILIES} from '../src/theme/theme';
import {getAqiAdvisory} from '../src/utils/aqi';

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  canGoBack: jest.fn(() => true),
} as unknown as never;

function collectAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => {
      const ch = node.props.children;
      return Array.isArray(ch) ? ch.join('') : String(ch ?? '');
    })
    .join(' | ');
}

function KeyboardProbe() {
  const {keyboardHeight, contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(32);
  return (
    <View onLayout={onKeyboardContainerLayout} testID="kb-container">
      <Text testID="kb-height">{keyboardHeight}</Text>
      <Text testID="kb-bottom">{contentBottomPadding}</Text>
    </View>
  );
}

describe('Caregiver copy, Splash thick Aerion, Keyboard handling, and About Us links', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('renders Splash with Homepage-style thick Aerion wordmark (no fontWeight fallback) and Caregiver Login button', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <SplashRoleScreen
            navigation={mockNavigation}
            route={{key: 'SplashRole', name: 'SplashRole'}}
          />
        </AppProvider>,
      );
    });

    const splashTitleUnit = tree.root.findByProps({
      testID: 'splash-brand-title',
    });
    const textChildren = splashTitleUnit.findAllByType(Text);
    expect(textChildren.length).toBeGreaterThan(1);
    const flatTitleStyle = StyleSheet.flatten(textChildren[0].props.style);
    expect(flatTitleStyle.fontFamily).toBe(FONT_FAMILIES.title);
    expect(flatTitleStyle.fontWeight).toBeUndefined();

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(2800);
    });
    expect(
      tree.root.findByProps({testID: 'role-caretaker-login'}).props.title,
    ).toBe('Caregiver Login');
  });

  test('uses Caregiver wording across Caregiver screens, Drawer, and SignUp UI', async () => {
    let drawerTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      drawerTree = ReactTestRenderer.create(
        <SideDrawer
          visible
          role="patient"
          onClose={jest.fn()}
          onNavigate={jest.fn()}
          onSignOut={jest.fn()}
        />,
      );
    });
    expect(collectAllText(drawerTree)).toContain("Caregiver's Detail");

    let loginTree!: ReactTestRenderer.ReactTestRenderer;
    let homeTree!: ReactTestRenderer.ReactTestRenderer;
    let ctTree!: ReactTestRenderer.ReactTestRenderer;
    let signUpTree!: ReactTestRenderer.ReactTestRenderer;
    const origFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    try {
      await ReactTestRenderer.act(async () => {
        loginTree = ReactTestRenderer.create(
          <AppProvider>
            <CaretakerLoginScreen
              navigation={mockNavigation}
              route={{key: 'CaretakerLogin', name: 'CaretakerLogin'}}
            />
          </AppProvider>,
        );
        homeTree = ReactTestRenderer.create(
          <AppProvider>
            <CaretakerHomeScreen
              navigation={mockNavigation}
              route={{key: 'CaretakerHome', name: 'CaretakerHome'}}
            />
          </AppProvider>,
        );
        ctTree = ReactTestRenderer.create(
          <AppProvider>
            <CaretakersScreen
              navigation={mockNavigation}
              route={{key: 'Caretakers', name: 'Caretakers'}}
            />
          </AppProvider>,
        );
        signUpTree = ReactTestRenderer.create(
          <AppProvider>
            <PatientSignUpScreen
              navigation={mockNavigation}
              route={{key: 'PatientSignUp', name: 'PatientSignUp'}}
            />
          </AppProvider>,
        );
      });

      expect(collectAllText(loginTree)).toContain('Caregiver Login');
      expect(collectAllText(homeTree)).toContain('Caregiver for');
      expect(collectAllText(ctTree)).toContain('Registered Caregivers');
      expect(collectAllText(signUpTree)).toContain('Add Caregiver (Optional)');
    } finally {
      await ReactTestRenderer.act(async () => {
        loginTree?.unmount();
        homeTree?.unmount();
        ctTree?.unmount();
        signUpTree?.unmount();
      });
      global.fetch = origFetch;
    }
  });

  test('renders AboutUsScreen with exact creator URLs underneath LinkedIn and GitHub labels', async () => {
    expect(CREATOR_PROFILES[0].linkedinDisplay).toBe(
      'www.linkedin.com/in/nevilpatel90',
    );
    expect(CREATOR_PROFILES[0].githubDisplay).toBe(
      'https://github.com/NevilPatel-31',
    );
    expect(CREATOR_PROFILES[1].linkedinDisplay).toBe(
      'https://www.linkedin.com/in/milin-shahh',
    );
    expect(CREATOR_PROFILES[1].githubDisplay).toBe(
      'https://github.com/milins369',
    );

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <AboutUsScreen
            navigation={mockNavigation}
            route={{key: 'AboutUs', name: 'AboutUs'}}
          />
        </AppProvider>,
      );
    });
    const allText = collectAllText(tree);
    expect(allText).toContain('www.linkedin.com/in/nevilpatel90');
    expect(allText).toContain('https://github.com/NevilPatel-31');
    expect(allText).toContain('https://www.linkedin.com/in/milin-shahh');
    expect(allText).toContain('https://github.com/milins369');
  });

  test('adjusts Android keyboard inset dynamically on screens and AnimatedPopupModal', async () => {
    const originalOs = Platform.OS;
    (Platform as {OS: string}).OS = 'android';
    const listeners: Record<string, ((e?: unknown) => void)[]> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      event: string,
      cb: (e?: unknown) => void,
    ) => {
      listeners[event] = listeners[event] || [];
      listeners[event].push(cb);
      return {remove: jest.fn()};
    }) as never);

    let probeTree!: ReactTestRenderer.ReactTestRenderer;
    let modalTree!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        probeTree = ReactTestRenderer.create(<KeyboardProbe />);
        modalTree = ReactTestRenderer.create(
          <AnimatedPopupModal visible onRequestClose={jest.fn()}>
            <Text>Input</Text>
          </AnimatedPopupModal>,
        );
      });

      const container = probeTree.root.findByProps({testID: 'kb-container'});
      await ReactTestRenderer.act(async () => {
        container.props.onLayout({nativeEvent: {layout: {height: 800}}});
      });

      // Simulate Android edge-to-edge opening a 300px keyboard without shrinking container height
      await ReactTestRenderer.act(async () => {
        for (const fn of listeners.keyboardDidShow || []) {
          fn({endCoordinates: {height: 300}});
        }
      });

      expect(
        probeTree.root.findByProps({testID: 'kb-height'}).props.children,
      ).toBe(300);
      expect(
        probeTree.root.findByProps({testID: 'kb-bottom'}).props.children,
      ).toBe(352);

      const modalRootView = modalTree.root.findAllByType(View)[0];
      const flatModalStyle = StyleSheet.flatten(modalRootView.props.style);
      expect(flatModalStyle.paddingBottom).toBe(314);

      await ReactTestRenderer.act(async () => {
        for (const fn of listeners.keyboardDidHide || []) {
          fn({});
        }
      });
      expect(
        probeTree.root.findByProps({testID: 'kb-height'}).props.children,
      ).toBe(0);
    } finally {
      (Platform as {OS: string}).OS = originalOs;
    }
  });

  test('LocationSelector with includeAqiStations={false} skips AQI station lookups and shows city names only', async () => {
    const origFetch = global.fetch;
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    let tree!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <LocationSelector
            includeAqiStations={false}
            value={{
              country: 'India',
              state: 'Gujarat',
              city: 'Ahmedabad',
              countryCode: 'IN',
            }}
            onChange={jest.fn()}
          />,
        );
      });

      const cityBtn = tree.root.findByProps({testID: 'location-picker-city'});
      await ReactTestRenderer.act(async () => {
        cityBtn.props.onPress();
      });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(collectAllText(tree)).not.toContain('Loading live AQI areas');
      expect(collectAllText(tree)).not.toContain('live AQI areas');
    } finally {
      await ReactTestRenderer.act(async () => {
        tree?.unmount();
      });
      global.fetch = origFetch;
    }
  });

  test('AqiAdvisoryCard renders sourceNotice unboxed with small font after PM Outlook', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AqiAdvisoryCard
          reading={{
            aqi: 109,
            city: 'Sanand',
            state: 'Gujarat',
            country: 'India',
            source: 'live',
            freshness: 'live',
            dominantPollutant: 'pm25',
            forecast: [
              {
                day: '2026-12-19',
                pollutant: 'pm25',
                avg: 120,
                min: 85,
                max: 135,
              },
            ],
            sourceNotice:
              'AQI for Sanand is unavailable. Showing air quality from your city/district (Ahmedabad).',
            updatedAt: new Date().toISOString(),
            advisory: getAqiAdvisory(109),
          }}
        />,
      );
    });

    const noticeNode = tree.root.findByProps({testID: 'aqi-source-notice'});
    expect(noticeNode.type).toBe(Text);
    const flatNoticeStyle = StyleSheet.flatten(noticeNode.props.style);
    expect(flatNoticeStyle.fontSize).toBeLessThanOrEqual(11);
    expect(flatNoticeStyle.backgroundColor).toBeUndefined();

    const textOrder = tree.root.findAll(
      n =>
        typeof n.type === 'string' &&
        (n.props?.testID === 'aqi-forecast-strip' ||
          n.props?.testID === 'aqi-source-notice'),
    );
    expect(textOrder.map(n => n.props.testID)).toEqual([
      'aqi-forecast-strip',
      'aqi-source-notice',
    ]);
  });

  test('CustomBottomBar renders transparent custom SVG dock icons with requested labels below', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <CustomBottomBar activeTab="Medications" onSelectTab={jest.fn()} />,
      );
    });

    const expectedTabs = [
      ['bottom-tab-medications', 'Reminders'],
      ['bottom-tab-2', 'Add Wearable'],
      ['bottom-tab-3', 'Breathwork'],
      ['bottom-tab-4', 'FAQs'],
    ] as const;
    for (const [id, label] of expectedTabs) {
      const tabNode = tree.root.findByProps({testID: id});
      const texts = tabNode.findAllByType(Text);
      expect(texts).toHaveLength(1);
      expect(texts[0].props.children).toBe(label);
    }

    expect(
      tree.root.findByProps({testID: 'dock-icon-medicine-kit'}).props.fill,
    ).toBe('none');
    expect(
      tree.root.findByProps({testID: 'dock-icon-smartwatch'}).props.fill,
    ).toBe('none');
    expect(
      tree.root.findByProps({testID: 'dock-icon-human-triggers'}).props.fill,
    ).toBe('none');
    expect(
      tree.root.findByProps({testID: 'dock-icon-chatbot'}).props.fill,
    ).toBe('none');
  });
});
