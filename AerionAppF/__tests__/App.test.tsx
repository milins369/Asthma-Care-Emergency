/**
 * @format
 */

import React from 'react';
import {Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import {AppLogo} from '../src/components/AppLogo';
import {AqiAdvisoryCard} from '../src/components/AqiAdvisoryCard';
import {getAqiAdvisory} from '../src/utils/aqi';

describe('Aerion UI components and root App', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('renders AppLogo inside circular frame', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<AppLogo size={96} />);
    });
    const root = tree!.root.findByProps({testID: 'app-logo'});
    expect(root).toBeTruthy();
  });

  test('renders AqiAdvisoryCard for Hazardous AQI reading', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AqiAdvisoryCard
          reading={{
            aqi: 325,
            city: 'New Delhi',
            state: 'Delhi',
            country: 'India',
            advisory: getAqiAdvisory(325),
            source: 'fallback',
            updatedAt: new Date().toISOString(),
          }}
        />,
      );
    });
    const scoreNode = tree!.root.findByProps({testID: 'aqi-score-value'});
    expect(scoreNode.props.children).toBe(325);
    const categoryNode = tree!.root.findByProps({testID: 'aqi-category-line'});
    expect(JSON.stringify(categoryNode.props.children)).toContain('Hazardous');
    const externalAdvisory = tree!.root.findByProps({
      testID: 'aqi-advisory-box',
    });
    const advisoryTextNode = externalAdvisory.findByType(Text);
    expect(advisoryTextNode.props.children).toContain(
      'Stay indoors with windows closed.',
    );
  });

  test('renders root App without crashing', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(<App />);
      });
      expect(
        tree.root.findAllByProps({testID: 'splash-brand-unit'}).length,
      ).toBeGreaterThan(0);
    } finally {
      await ReactTestRenderer.act(async () => {
        tree?.unmount();
      });
    }
  });
});
