export type DayPeriod = 'Morning' | 'Afternoon' | 'Evening' | 'Night';

export function getTimeOfDayGreeting(date: Date = new Date()): DayPeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return 'Morning';
  }
  if (hour >= 12 && hour < 17) {
    return 'Afternoon';
  }
  if (hour >= 17 && hour < 21) {
    return 'Evening';
  }
  return 'Night';
}

export function getGreetingParts(
  firstName: string,
  date: Date = new Date(),
): {prefix: string; secondLine: string; fullLine: string} {
  const period = getTimeOfDayGreeting(date);
  const cleanName = firstName.trim() || 'there';
  const secondLine = `${period}, ${cleanName}!`;
  return {
    prefix: 'Good',
    secondLine,
    fullLine: `Good ${secondLine}`,
  };
}

export function getAdaptiveGreetingSize(
  text: string,
  availableWidth: number,
  maxSize: number = 34,
  minSize: number = 18,
): number {
  const charCount = Math.max(1, text.length);
  const safeWidth = Math.max(200, availableWidth);
  const fitted = Math.floor(safeWidth / (charCount * 0.5));
  return Math.max(minSize, Math.min(maxSize, fitted));
}

export function formatGreeting(
  firstName: string,
  date: Date = new Date(),
): string {
  return getGreetingParts(firstName, date).fullLine;
}
