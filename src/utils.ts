import { CATEGORIES, type Category } from './types';

export const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

let counter = 0;
export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Monday = 0 ... Sunday = 6 */
export function weekdayIndex(date: Date = new Date()): number {
  return (date.getDay() + 6) % 7;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export interface DayCell {
  key: string;
  letter: string;
  date: Date;
  isToday: boolean;
}

/** Last seven days, oldest first, ending today. */
export function lastSevenDays(now: Date = new Date()): DayCell[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - (6 - i));
    return {
      key: dayKey(d),
      letter: WEEKDAY_LETTERS[weekdayIndex(d)],
      date: d,
      isToday: i === 6,
    };
  });
}

export function fmtTime(totalMinutes: number): string {
  const m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

export function fmtMinutes(total: number): string {
  const rounded = Math.max(0, Math.round(total));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function fmtNumber(n: number): string {
  return n.toLocaleString('en-IN');
}

export function fmtMoney(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export interface CalCell {
  key: string;
  date: Date;
  inMonth: boolean;
  isToday: boolean;
}

/** Reads a YYYY-MM-DD key as a local date (no timezone drift). */
export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map((n) => parseInt(n, 10));
  return new Date(y || 2027, (m || 1) - 1, d || 1);
}

/** Grid for one month, long enough to hold every day of that month. weekStart: 1 = Monday, 0 = Sunday. */
export function monthMatrix(year: number, month: number, weekStart: 1 | 0 = 1): CalCell[] {
  const first = new Date(year, month, 1);
  const offset = weekStart === 0 ? first.getDay() : weekdayIndex(first);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const start = new Date(year, month, 1 - offset);
  const todayKey = dayKey(new Date());
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return {
      key: dayKey(d),
      date: d,
      inMonth: d.getMonth() === month && d.getFullYear() === year,
      isToday: dayKey(d) === todayKey,
    };
  });
}

/** Seven days for the week that holds the given date. weekStart: 1 = Monday, 0 = Sunday. */
export function weekDays(date: Date, weekStart: 1 | 0 = 1): CalCell[] {
  const offset = weekStart === 0 ? date.getDay() : weekdayIndex(date);
  const first = new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
  const todayKey = dayKey(new Date());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    return { key: dayKey(d), date: d, inMonth: true, isToday: dayKey(d) === todayKey };
  });
}

/** Time label that respects the 24h / 12h setting. */
export function formatClock(totalMinutes: number, timeFormat: '24h' | '12h' = '24h'): string {
  const m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = pad2(m % 60);
  if (timeFormat === '12h') {
    const suffix = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${mm} ${suffix}`;
  }
  return `${pad2(h)}:${mm}`;
}

/** Date label that respects the day/month/year order setting. */
export function formatDateKey(key: string, dateFormat: 'dmy' | 'mdy' | 'ymd' = 'dmy'): string {
  const d = parseDayKey(key);
  const dd = pad2(d.getDate());
  const mm = pad2(d.getMonth() + 1);
  const yyyy = d.getFullYear();
  if (dateFormat === 'mdy') return `${mm}/${dd}/${yyyy}`;
  if (dateFormat === 'ymd') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

/** Weekday labels in the order of the chosen week start. */
export function weekdayLabels(weekStart: 0 | 1 = 1): string[] {
  return weekStart === 0 ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : [...WEEKDAY_SHORT];
}

export function partOfDayGreeting(hour: number): [string, string] {
  if (hour < 5) return ['Still', 'up?'];
  if (hour < 12) return ['Good', 'morning.'];
  if (hour < 17) return ['Good', 'afternoon.'];
  return ['Good', 'evening.'];
}

/** "5 days to 2028" before the year, "Day 12 of 2028" inside it. */
export function yearStatus(now: Date = new Date()): string {
  const year = now.getFullYear();
  const start = new Date(year, 0, 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((start.getTime() - today.getTime()) / 86400000);
  if (diffDays > 0) {
    return diffDays === 1 ? `1 day to ${year}` : `${diffDays} days to ${year}`;
  }
  const dayOfYear = Math.round((today.getTime() - start.getTime()) / 86400000) + 1;
  if (dayOfYear >= 1 && dayOfYear <= 366) return `Day ${dayOfYear} of ${year}`;
  return 'A new year, calmly planned';
}

export function goalProgress(goal: { milestones: { done: boolean }[] }): number {
  if (goal.milestones.length === 0) return 0;
  const done = goal.milestones.filter((m) => m.done).length;
  return Math.round((done / goal.milestones.length) * 100);
}

export function average(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export interface ParsedTask {
  title: string;
  area: Category;
  minutes: number;
}

/** Understands "Draft notes 45m #work", "Call Amma 15 min people", "Read 1h". */
export function parseTaskInput(raw: string): ParsedTask {
  const original = raw.trim();
  let text = original;
  let minutes = 25;
  let area: Category | null = null;

  const hoursMin = text.match(/\b(\d+)\s*(?:h|hr|hrs|hour|hours)\b(?:\s*(\d+)\s*(?:m|min|mins|minutes)\b)?/i);
  const onlyMin = text.match(/\b(\d+)\s*(?:m|min|mins|minutes)\b/i);
  if (hoursMin) {
    minutes = parseInt(hoursMin[1], 10) * 60 + (hoursMin[2] ? parseInt(hoursMin[2], 10) : 0);
    text = text.replace(hoursMin[0], ' ');
  } else if (onlyMin) {
    minutes = parseInt(onlyMin[1], 10);
    text = text.replace(onlyMin[0], ' ');
  }

  text = text.replace(/#([a-zA-Z]+)/g, (match, word: string) => {
    const found = CATEGORIES.find((c) => c.toLowerCase() === word.toLowerCase());
    if (found) {
      area = found;
      return ' ';
    }
    return match;
  });

  if (!area) {
    for (const c of CATEGORIES) {
      const re = new RegExp(`\\b${c}\\b`, 'i');
      if (re.test(text)) {
        area = c;
        text = text.replace(re, ' ');
        break;
      }
    }
  }

  minutes = clamp(Math.round(minutes / 5) * 5, 5, 480);
  const title = text.replace(/\s+/g, ' ').trim() || original;
  return { title, area: area ?? 'Life', minutes };
}
