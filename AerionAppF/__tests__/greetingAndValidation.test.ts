import {
  formatGreeting,
  getAdaptiveGreetingSize,
  getTimeOfDayGreeting,
} from '../src/utils/greeting';
import {
  extractFirstName,
  formatTime24To12,
  generateRandomLinkCode,
  isValidLinkCode,
  validateCaretakersList,
} from '../src/utils/validation';

describe('Greeting and Validation helpers', () => {
  test('computes Morning, Afternoon, Evening, Night accurately', () => {
    expect(getTimeOfDayGreeting(new Date(2026, 0, 1, 8, 15))).toBe('Morning');
    expect(getTimeOfDayGreeting(new Date(2026, 0, 1, 14, 0))).toBe('Afternoon');
    expect(getTimeOfDayGreeting(new Date(2026, 0, 1, 18, 30))).toBe('Evening');
    expect(getTimeOfDayGreeting(new Date(2026, 0, 1, 22, 10))).toBe('Night');
    expect(getTimeOfDayGreeting(new Date(2026, 0, 1, 3, 45))).toBe('Night');
  });

  test('formats dynamic single-line greeting with patient first name', () => {
    const greeting = formatGreeting('Aarav', new Date(2026, 0, 1, 9, 0));
    expect(greeting).toBe('Good Morning, Aarav!');

    const shortSize = getAdaptiveGreetingSize('Good Night, Raj!', 342);
    const longSize = getAdaptiveGreetingSize(
      'Good Afternoon, Chandrasekharan!',
      342,
    );
    expect(shortSize).toBeGreaterThan(longSize);
    expect(longSize).toBeGreaterThanOrEqual(18);
  });

  test('validates Patient Link Code generation, time formatting, and caretaker bounds', () => {
    const generated = generateRandomLinkCode();
    expect(isValidLinkCode(generated)).toBe(true);
    expect(isValidLinkCode('12345')).toBe(false);
    expect(isValidLinkCode('has space')).toBe(false);

    expect(extractFirstName('  Aarav   Mehta ')).toBe('Aarav');
    expect(formatTime24To12('08:30')).toBe('8:30 AM');
    expect(formatTime24To12('21:05')).toBe('9:05 PM');

    expect(validateCaretakersList([])).toBeNull();
    expect(
      validateCaretakersList([
        {id: '1', fullName: 'A', phone: '9876543210', email: 'a@b.com'},
        {id: '2', fullName: 'B', phone: '9876543211', email: 'b@b.com'},
        {id: '3', fullName: 'C', phone: '9876543212', email: 'c@b.com'},
        {id: '4', fullName: 'D', phone: '9876543213', email: 'd@b.com'},
        {id: '5', fullName: 'E', phone: '9876543214', email: 'e@b.com'},
      ]),
    ).toContain('maximum of 4');
  });
});
