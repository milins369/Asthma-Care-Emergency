import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  WheelTimePicker,
  dateToWheelTime,
  wheelTimeToDate,
} from '../src/components/WheelTimePicker';

describe('WheelTimePicker AM/PM & center snap', () => {
  test('renders uppercase AM and PM instead of lowercase am/pm', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <WheelTimePicker
          value={{hour: 8, minute: 30, period: 'am'}}
          onTimeChange={jest.fn()}
        />,
      );
    });

    const periodCol = tree.root.findByProps({testID: 'wheel-period'});
    const periodTexts = periodCol
      .findAllByType(require('react-native').Text)
      .map(n => n.props.children);

    expect(periodTexts).toContain('AM');
    expect(periodTexts).toContain('PM');
    expect(periodTexts).not.toContain('am');
    expect(periodTexts).not.toContain('pm');
  });

  test('converts cleanly between Date and WheelTimeValue including AM/PM', () => {
    const evening = new Date(2026, 5, 10, 20, 5, 0, 0);
    const wheel = dateToWheelTime(evening);
    expect(wheel).toEqual({hour: 8, minute: 5, period: 'pm'});

    const roundTrip = wheelTimeToDate(wheel, evening);
    expect(roundTrip.getHours()).toBe(20);
    expect(roundTrip.getMinutes()).toBe(5);
  });
});
