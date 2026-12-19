import React from 'react';
import {AccessibilityInfo, Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {BloodGroupSelector} from '../src/components/BloodGroupSelector';
import {CaretakerBottomBar} from '../src/components/CaretakerBottomBar';
import {CustomBottomBar} from '../src/components/CustomBottomBar';
import {SideDrawer} from '../src/components/SideDrawer';
import {AppProvider} from '../src/context/AppContext';
import {BLOOD_GROUPS} from '../src/data/constants';
import {AboutUsScreen} from '../src/screens/AboutUsScreen';
import {CaretakerHomeScreen} from '../src/screens/CaretakerHomeScreen';
import {CaretakerProfileScreen} from '../src/screens/CaretakerProfileScreen';
import {CompleteProfileScreen} from '../src/screens/CompleteProfileScreen';
import {HomeScreen} from '../src/screens/HomeScreen';
import {MedicationsScreen} from '../src/screens/MedicationsScreen';
import {PatientAuthHubScreen} from '../src/screens/PatientAuthHubScreen';
import {PatientDetailScreen} from '../src/screens/PatientDetailScreen';
import {PatientLoginScreen} from '../src/screens/PatientLoginScreen';
import {ProfileScreen} from '../src/screens/ProfileScreen';
import {SplashRoleScreen} from '../src/screens/SplashRoleScreen';
import {SPLASH_MOTION, TRANSITION_MOTION, TYPOGRAPHY} from '../src/theme/theme';

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  canGoBack: jest.fn(() => true),
} as unknown as never;

describe('Aerion screen & shell UI smoke tests', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('renders PatientAuthHubScreen with Login and Sign Up buttons', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <PatientAuthHubScreen
            navigation={mockNavigation}
            route={{key: 'PatientAuthHub', name: 'PatientAuthHub'}}
          />
        </AppProvider>,
      );
    });
    expect(
      tree!.root.findByProps({testID: 'patient-hub-login-btn'}),
    ).toBeTruthy();
    expect(
      tree!.root.findByProps({testID: 'patient-hub-signup-btn'}),
    ).toBeTruthy();
  });

  test('renders AboutUsScreen with creator LinkedIn and GitHub rows', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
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
    expect(
      tree!.root.findByProps({testID: 'about-linkedin-Nevil Patel'}),
    ).toBeTruthy();
    expect(
      tree!.root.findByProps({testID: 'about-github-Milin Shah'}),
    ).toBeTruthy();
  });

  test('renders CustomBottomBar with 4 tab buttons and swipe-up SOS button for Patients', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <CustomBottomBar activeTab="Home" onSelectTab={jest.fn()} />,
      );
    });
    expect(
      tree!.root.findByProps({testID: 'bottom-tab-medications'}),
    ).toBeTruthy();
    expect(tree!.root.findByProps({testID: 'bottom-tab-2'})).toBeTruthy();
    expect(tree!.root.findByProps({testID: 'bottom-tab-3'})).toBeTruthy();
    expect(tree!.root.findByProps({testID: 'bottom-tab-4'})).toBeTruthy();
    expect(tree!.root.findByProps({testID: 'sos-swipe-button'})).toBeTruthy();
  });

  test('renders CaretakerBottomBar without SOS, Vitals, Triggers, or Insights', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <CaretakerBottomBar activeTab="Dashboard" onSelectTab={jest.fn()} />,
      );
    });
    expect(
      tree!.root.findByProps({testID: 'caretaker-tab-dashboard'}),
    ).toBeTruthy();
    expect(
      tree!.root.findByProps({testID: 'caretaker-tab-medications'}),
    ).toBeTruthy();
    expect(
      tree!.root.findAllByProps({testID: 'sos-swipe-button'}),
    ).toHaveLength(0);
    expect(tree!.root.findAllByProps({testID: 'bottom-tab-2'})).toHaveLength(0);
    expect(tree!.root.findAllByProps({testID: 'bottom-tab-3'})).toHaveLength(0);
    expect(tree!.root.findAllByProps({testID: 'bottom-tab-4'})).toHaveLength(0);
  });

  test('renders patient vs caretaker SideDrawer options accurately', async () => {
    let patientDrawer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      patientDrawer = ReactTestRenderer.create(
        <SideDrawer
          visible
          role="patient"
          onClose={jest.fn()}
          onNavigate={jest.fn()}
          onSignOut={jest.fn()}
        />,
      );
    });
    expect(
      patientDrawer!.root.findByProps({testID: 'drawer-item-Profile'}),
    ).toBeTruthy();
    expect(
      patientDrawer!.root.findByProps({testID: 'drawer-item-Caretakers'}),
    ).toBeTruthy();
    expect(
      patientDrawer!.root.findByProps({testID: 'drawer-item-AiVoiceCall'}),
    ).toBeTruthy();
    expect(
      patientDrawer!.root.findByProps({testID: 'drawer-item-AboutUs'}),
    ).toBeTruthy();

    let caretakerDrawer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      caretakerDrawer = ReactTestRenderer.create(
        <SideDrawer
          visible
          role="caretaker"
          onClose={jest.fn()}
          onNavigate={jest.fn()}
          onSignOut={jest.fn()}
        />,
      );
    });
    expect(
      caretakerDrawer!.root.findByProps({
        testID: 'drawer-item-CaretakerProfile',
      }),
    ).toBeTruthy();
    expect(
      caretakerDrawer!.root.findByProps({testID: 'drawer-item-PatientDetail'}),
    ).toBeTruthy();
    expect(
      caretakerDrawer!.root.findByProps({testID: 'drawer-item-AboutUs'}),
    ).toBeTruthy();
    expect(
      caretakerDrawer!.root.findAllByProps({
        testID: 'drawer-item-AiVoiceCall',
      }),
    ).toHaveLength(0);
    expect(
      caretakerDrawer!.root.findAllByProps({
        testID: 'drawer-item-Caretakers',
      }),
    ).toHaveLength(0);
  });

  test('renders BloodGroupSelector and Caretaker screens cleanly', async () => {
    const onSelect = jest.fn();
    let bgTree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      bgTree = ReactTestRenderer.create(
        <BloodGroupSelector value="O+" onChange={onSelect} />,
      );
    });
    for (const bg of BLOOD_GROUPS) {
      expect(bgTree!.root.findByProps({testID: `blood-group-${bg}`})).toBeTruthy();
    }

    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('Offline in unit test'));
    let allScreensTree!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        allScreensTree = ReactTestRenderer.create(
          <AppProvider>
            <HomeScreen
              navigation={mockNavigation}
              route={{key: 'Home', name: 'Home'}}
            />
            <CompleteProfileScreen
              navigation={mockNavigation}
              route={{key: 'CompleteProfile', name: 'CompleteProfile'}}
            />
            <MedicationsScreen
              navigation={mockNavigation}
              route={{key: 'Medications', name: 'Medications'}}
            />
            <ProfileScreen
              navigation={mockNavigation}
              route={{key: 'Profile', name: 'Profile'}}
            />
            <CaretakerHomeScreen
              navigation={mockNavigation}
              route={{key: 'CaretakerHome', name: 'CaretakerHome'}}
            />
            <CaretakerProfileScreen
              navigation={mockNavigation}
              route={{key: 'CaretakerProfile', name: 'CaretakerProfile'}}
            />
            <PatientDetailScreen
              navigation={mockNavigation}
              route={{key: 'PatientDetail', name: 'PatientDetail'}}
            />
          </AppProvider>,
        );
      });
    } finally {
      await ReactTestRenderer.act(async () => {
        allScreensTree?.unmount();
      });
      global.fetch = originalFetch;
    }
  });

  test('ProfileScreen defaults to read-only View Mode and unlocks edit controls only after pressing Edit', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <ProfileScreen
            navigation={mockNavigation}
            route={{key: 'Profile', name: 'Profile'}}
          />
        </AppProvider>,
      );
    });

    expect(
      tree.root.findAllByProps({testID: 'profile-edit-btn'}).length,
    ).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({testID: 'profile-save-btn'}).length).toBe(
      0,
    );
    expect(tree.root.findAllByType(BloodGroupSelector).length).toBe(0);

    const editBtn = tree.root.findByProps({testID: 'profile-edit-btn'});
    await ReactTestRenderer.act(async () => {
      editBtn.props.onPress();
      jest.advanceTimersByTime(260);
    });

    expect(
      tree.root.findAllByProps({testID: 'profile-save-btn'}).length,
    ).toBeGreaterThan(0);
    expect(tree.root.findAllByType(BloodGroupSelector).length).toBe(1);
  });

  test('PatientLoginScreen shows small inline field errors on empty submit', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <PatientLoginScreen
            navigation={mockNavigation}
            route={{key: 'PatientLogin', name: 'PatientLogin'}}
          />
        </AppProvider>,
      );
    });

    const submitBtn = tree.root.findByProps({testID: 'patient-login-submit'});
    await ReactTestRenderer.act(async () => {
      submitBtn.props.onPress();
    });

    const renderedText = JSON.stringify(tree.toJSON());
    expect(renderedText).toContain('Email is required.');
    expect(renderedText).toContain('Phone number is required.');
    expect(renderedText).toContain('Password is required.');
  });

  test('SplashRoleScreen displays reusable splash, holds until 2500ms after 660ms entry, and transitions cleanly via 380ms main entry', async () => {
    expect(SPLASH_MOTION.introDurationMs).toBe(660);
    expect(SPLASH_MOTION.introScaleStart).toBe(0.93);
    expect(SPLASH_MOTION.holdUntilMs).toBe(2500);
    expect(SPLASH_MOTION.holdDurationMs).toBe(1840);
    expect(SPLASH_MOTION.exitDurationMs).toBe(220);
    expect(SPLASH_MOTION.exitTranslateY).toBe(-8);
    expect(SPLASH_MOTION.mainEntryDurationMs).toBe(380);
    expect(SPLASH_MOTION.mainEntryTranslateY).toBe(10);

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

    // Initially renders minimal Splash unit (logo + title together)
    expect(
      tree.root.findAllByProps({testID: 'splash-brand-unit'}).length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAllByProps({testID: 'role-patient-login'}).length,
    ).toBe(0);

    // Still holding calmly at 1600ms
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(1600);
    });
    expect(
      tree.root.findAllByProps({testID: 'splash-brand-unit'}).length,
    ).toBeGreaterThan(0);

    // After 2500ms hold + 220ms exit (+32ms safety), transitions to main screen entry
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(1250);
    });
    expect(
      tree.root.findAllByProps({testID: 'splash-main-entry'}).length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAllByProps({testID: 'role-patient-login'}).length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAllByProps({testID: 'role-caretaker-login'}).length,
    ).toBeGreaterThan(0);
  });

  test('SplashRoleScreen respects reduced-motion accessibility settings', async () => {
    const spy = jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);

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

    // Reduced motion completes within 700ms (140 + 320 + 120 + 24ms)
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(700);
    });

    expect(
      tree.root.findAllByProps({testID: 'splash-main-entry'}).length,
    ).toBeGreaterThan(0);
    spy.mockRestore();
  });

  test('enforces smooth transition timings, enlarged wordmark scale, and CompleteProfile multi-step Yes/No transitions', async () => {
    expect(TRANSITION_MOTION.pressScale).toBe(0.965);
    expect(TRANSITION_MOTION.pressInDurationMs).toBe(90);
    expect(TRANSITION_MOTION.pressOutDurationMs).toBe(160);
    expect(TRANSITION_MOTION.hoverLiftY).toBe(-1);
    expect(TRANSITION_MOTION.hoverDurationMs).toBe(150);
    expect(TRANSITION_MOTION.screenInDurationMs).toBe(320);
    expect(TRANSITION_MOTION.screenInTranslateY).toBe(10);
    expect(TRANSITION_MOTION.tabFadeDurationMs).toBe(240);
    expect(TRANSITION_MOTION.stepTransitionDurationMs).toBe(260);
    expect(TRANSITION_MOTION.stepPillDurationMs).toBe(300);

    expect(TYPOGRAPHY.brandWordmark.fontSize).toBeGreaterThanOrEqual(38);
    expect(TYPOGRAPHY.brandWordmarkInline.fontSize).toBeGreaterThanOrEqual(30);

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <CompleteProfileScreen
            navigation={mockNavigation}
            route={{key: 'CompleteProfile', name: 'CompleteProfile'}}
          />
        </AppProvider>,
      );
    });

    expect(
      tree.root.findByProps({testID: 'onboarding-step-0'}),
    ).toBeTruthy();
    expect(
      tree.root.findByProps({testID: 'step-progress-bar'}),
    ).toBeTruthy();

    // Select a trigger and click Next -> transitions immediately with Reanimated step slide
    const dustChip = tree.root.findByProps({testID: 'trigger-checkbox-Dust'});
    await ReactTestRenderer.act(async () => {
      dustChip.props.onPress();
    });
    const nextBtn1 = tree.root.findByProps({testID: 'onboarding-next-btn'});
    await ReactTestRenderer.act(async () => {
      nextBtn1.props.onPress();
    });

    expect(
      tree.root.findByProps({testID: 'onboarding-step-1'}),
    ).toBeTruthy();

    // Advance from Location (Step 1) to Residency Yes/No (Step 2)
    const nextBtn2 = tree.root.findByProps({testID: 'onboarding-next-btn'});
    await ReactTestRenderer.act(async () => {
      nextBtn2.props.onPress();
    });

    expect(
      tree.root.findByProps({testID: 'onboarding-step-2'}),
    ).toBeTruthy();

    // Tap "Yes" choice card -> transitions smoothly to Blood Group (Step 3)
    const yesChoice = tree.root.findByProps({testID: 'residency-yes'});
    await ReactTestRenderer.act(async () => {
      yesChoice.props.onPress();
    });

    expect(
      tree.root.findByProps({testID: 'onboarding-step-3'}),
    ).toBeTruthy();
    expect(
      tree.root.findByProps({testID: 'onboarding-save-btn'}),
    ).toBeTruthy();
  });

  test('renders slow clockwise dual-corner AmbientCanvasBackground (#FFECB5 + #A8CFF0) behind white screens', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('Offline in unit test'));
    let tree!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <AppProvider>
            <HomeScreen
              navigation={mockNavigation}
              route={{key: 'Home', name: 'Home'}}
            />
          </AppProvider>,
        );
      });

      const bg = tree.root.findByProps({testID: 'ambient-canvas-background'});
      expect(bg).toBeTruthy();
      expect(
        bg.findAllByProps({stopColor: '#FFECB5'}).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        bg.findAllByProps({stopColor: '#A8CFF0'}).length,
      ).toBeGreaterThanOrEqual(1);

      const greetingWrapper = tree.root.findByProps({testID: 'home-greeting'});
      const greetingText = greetingWrapper.findByType(Text);
      expect(greetingText.props.numberOfLines).toBe(1);
      expect(String(greetingText.props.children)).toContain('Good ');

      const dashNodes = tree.root.findAllByProps({
        testID: 'home-dashboard-topic',
      });
      const aqiNodes = tree.root.findAllByProps({testID: 'home-aqi-topic'});
      const dashText = dashNodes.find(n => n.type === Text);
      const aqiText = aqiNodes.find(n => n.type === Text);
      const flatDash = Object.assign({}, ...[].concat(dashText?.props.style));
      const flatAqi = Object.assign({}, ...[].concat(aqiText?.props.style));
      expect(flatDash.fontFamily).toBe('AmazonEmber-Bold');
      expect(flatAqi.fontFamily).toBe('AmazonEmber-Bold');
      expect(flatDash.fontSize).toBe(23);
      expect(flatAqi.fontSize).toBe(23);
    } finally {
      await ReactTestRenderer.act(async () => {
        tree?.unmount();
      });
      global.fetch = originalFetch;
    }
  });
});
