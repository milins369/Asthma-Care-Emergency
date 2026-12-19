import {MAX_CARETAKERS, MIN_CARETAKERS} from '../data/constants';
import type {Caretaker} from '../types/models';

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export function isValidPhone(phone: string): boolean {
  const digits = normalizePhone(phone);
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidPatientUid(uid: string): boolean {
  return /^\d{6}$/.test(uid.trim());
}

/**
 * Generates a random 6-digit numeric patient ID (100000-999999).
 */
export function generateRandomPatientUid(): string {
  return String(100000 + randomIndex(900000));
}

const LINK_CODE_DIGITS = '0123456789';
const LINK_CODE_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LINK_CODE_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const LINK_CODE_SYMBOLS = '@#$%&*!?';
const LINK_CODE_ALL =
  LINK_CODE_DIGITS + LINK_CODE_UPPER + LINK_CODE_LOWER + LINK_CODE_SYMBOLS;

function randomIndex(maxExclusive: number): number {
  const webCrypto = (
    globalThis as unknown as {
      crypto?: {getRandomValues?: (arr: Uint32Array) => Uint32Array};
    }
  ).crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    webCrypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Generates a cryptographically shuffled random Patient Link Code containing
 * numbers, uppercase/lowercase letters, and safe special characters.
 */
export function generateRandomLinkCode(length: number = 9): string {
  const chars: string[] = [
    LINK_CODE_DIGITS[randomIndex(LINK_CODE_DIGITS.length)],
    LINK_CODE_DIGITS[randomIndex(LINK_CODE_DIGITS.length)],
    LINK_CODE_UPPER[randomIndex(LINK_CODE_UPPER.length)],
    LINK_CODE_UPPER[randomIndex(LINK_CODE_UPPER.length)],
    LINK_CODE_LOWER[randomIndex(LINK_CODE_LOWER.length)],
    LINK_CODE_LOWER[randomIndex(LINK_CODE_LOWER.length)],
    LINK_CODE_SYMBOLS[randomIndex(LINK_CODE_SYMBOLS.length)],
    LINK_CODE_SYMBOLS[randomIndex(LINK_CODE_SYMBOLS.length)],
  ];
  while (chars.length < Math.max(8, length)) {
    chars.push(LINK_CODE_ALL[randomIndex(LINK_CODE_ALL.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function isValidLinkCode(code: string): boolean {
  const trimmed = code.trim();
  return trimmed.length >= 6 && trimmed.length <= 24 && !/\s/.test(trimmed);
}

export function extractFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) {
    return '';
  }
  return trimmed.split(/\s+/)[0];
}

export interface StructuredName {
  firstName: string;
  middleName: string;
  lastName: string;
}

export function buildFullName(parts: {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  fullName?: string;
}): string {
  const combined = [
    parts.firstName?.trim() ?? '',
    parts.middleName?.trim() ?? '',
    parts.lastName?.trim() ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  if (combined) {
    return combined;
  }
  return (parts.fullName ?? '').trim();
}

export function splitFullName(fullName: string): StructuredName {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return {firstName: '', middleName: '', lastName: ''};
  }
  if (tokens.length === 1) {
    return {firstName: tokens[0], middleName: '', lastName: ''};
  }
  if (tokens.length === 2) {
    return {firstName: tokens[0], middleName: '', lastName: tokens[1]};
  }
  return {
    firstName: tokens[0],
    middleName: tokens.slice(1, -1).join(' '),
    lastName: tokens[tokens.length - 1],
  };
}

export function resolveStructuredName(person?: {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  fullName?: string;
} | null): StructuredName {
  if (!person) {
    return {firstName: '', middleName: '', lastName: ''};
  }
  if (person.firstName?.trim() || person.lastName?.trim()) {
    return {
      firstName: person.firstName?.trim() ?? '',
      middleName: person.middleName?.trim() ?? '',
      lastName: person.lastName?.trim() ?? '',
    };
  }
  return splitFullName(person.fullName ?? '');
}

export function resolveFirstName(
  person?: {firstName?: string; fullName?: string} | null,
): string {
  const explicit = person?.firstName?.trim();
  if (explicit) {
    return explicit;
  }
  return extractFirstName(person?.fullName ?? '');
}

export function normalizeNameToken(value?: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function parseIsoDateSafe(
  isoDate?: string,
  fallbackDate: Date = new Date(2000, 0, 1),
): Date {
  if (!isoDate) {
    return new Date(fallbackDate.getTime());
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const parsed = new Date(year, month, day);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  const direct = new Date(isoDate);
  return Number.isNaN(direct.getTime())
    ? new Date(fallbackDate.getTime())
    : direct;
}

export function normalizeDobToIso(raw?: string): string {
  if (!raw) {
    return '';
  }
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return trimmed;
}

export function formatDisplayDate(isoDate: string): string {
  return normalizeDobToIso(isoDate);
}

export function toIsoDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatTime24To12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    return hhmm;
  }
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

export function formatDateToTime24(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const WEEKDAY_SHORT_LABELS = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

export const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export function formatRepeatScheduleLabel(
  repeatMode?: 'once' | 'daily' | 'weekly',
  repeatDays?: number[],
): string {
  const mode = repeatMode ?? 'daily';
  if (mode === 'once') {
    return 'Single';
  }
  if (mode === 'weekly') {
    const valid = Array.from(
      new Set((repeatDays ?? []).filter(d => d >= 0 && d <= 6)),
    ).sort((a, b) => a - b);
    if (valid.length === 0) {
      return 'Weekly';
    }
    if (valid.length === 7) {
      return 'Daily';
    }
    return valid.map(d => WEEKDAY_SHORT_LABELS[d]).join(', ');
  }
  return 'Daily';
}

export function computeSnoozedTime24(
  minutes: number = 5,
  fromDate: Date = new Date(),
): string {
  const next = new Date(fromDate.getTime() + Math.max(1, minutes) * 60_000);
  return formatDateToTime24(next);
}

export function parseTime24ToDate(hhmm: string): Date {
  const now = new Date();
  const [hStr, mStr] = hhmm.split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);
  if (!Number.isNaN(hours) && !Number.isNaN(minutes)) {
    now.setHours(hours, minutes, 0, 0);
  }
  return now;
}

export function validateCaretakersList(caretakers: Caretaker[]): string | null {
  if (caretakers.length < MIN_CARETAKERS) {
    return `Please add at least ${MIN_CARETAKERS} caregiver.`;
  }
  if (caretakers.length > MAX_CARETAKERS) {
    return `You can add a maximum of ${MAX_CARETAKERS} caregivers.`;
  }
  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();

  for (let i = 0; i < caretakers.length; i += 1) {
    const c = caretakers[i];
    const idx = i + 1;
    const hasStructured =
      c.firstName !== undefined || c.lastName !== undefined;
    if (hasStructured) {
      if (!c.firstName?.trim()) {
        return `Please enter Caregiver ${idx}'s first name.`;
      }
    } else if (!c.fullName.trim()) {
      return `Please enter Caregiver ${idx}'s full name.`;
    }
    if (!isValidPhone(c.phone)) {
      return `Please enter a valid phone number for Caregiver ${idx}.`;
    }
    if (!isValidEmail(c.email)) {
      return `Please enter a valid email address for Caregiver ${idx}.`;
    }

    const normalizedPhone = normalizePhone(c.phone);
    const normalizedEmail = c.email.trim().toLowerCase();
    if (seenPhones.has(normalizedPhone)) {
      return `Caregiver ${idx}'s phone number duplicates another caregiver in your list.`;
    }
    if (seenEmails.has(normalizedEmail)) {
      return `Caregiver ${idx}'s email duplicates another caregiver in your list.`;
    }
    seenPhones.add(normalizedPhone);
    seenEmails.add(normalizedEmail);

    const code = c.linkCode?.trim();
    if (code) {
      if (seenCodes.has(code)) {
        return `Caregiver ${idx} must have a distinct Patient Link Code.`;
      }
      seenCodes.add(code);
    }
  }
  return null;
}

export function generateId(prefix: string = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
