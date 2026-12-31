// All daily grouping uses a plain YYYY-MM-DD string in London time. Arithmetic on those
// strings goes through UTC midnights, so clock changes can't shift a day or a week.

export const TIME_ZONE = 'Europe/London';
const DAY = 86_400_000;

const dateFmt = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23' });
const timeFmt = new Intl.DateTimeFormat('en-GB', {
	timeZone: TIME_ZONE,
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

export function localDate(at: Date = new Date()): string {
	const p = Object.fromEntries(dateFmt.formatToParts(at).map((x) => [x.type, x.value]));
	return `${p.year}-${p.month}-${p.day}`;
}

export const localTime = (at: Date | string) => timeFmt.format(new Date(at));

/** A drink logged after midnight and before 04:00 belongs to the night before. */
export function drinkDate(at: Date = new Date()): string {
	const day = localDate(at);
	return Number(hourFmt.format(at)) < 4 ? addDays(day, -1) : day;
}

const toUtc = (d: string) => Date.parse(`${d}T00:00:00Z`);

export function isDate(d: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
	const t = toUtc(d);
	return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

export const addDays = (d: string, n: number) => new Date(toUtc(d) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY);

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const weekday = (d: string): Weekday => WEEKDAYS[new Date(toUtc(d)).getUTCDay()];
export const mondayOf = (d: string) => addDays(d, -((new Date(toUtc(d)).getUTCDay() + 6) % 7));

export function dateRange(from: string, to: string): string[] {
	const n = diffDays(from, to);
	return Array.from({ length: Math.max(0, n + 1) }, (_, i) => addDays(from, i));
}

/** The UTC instant for a London wall-clock time on a given day. */
export function instantFor(date: string, time: string): Date {
	const naive = Date.parse(`${date}T${time}:00Z`);
	for (const offset of [0, 60]) {
		const at = new Date(naive - offset * 60_000);
		if (localDate(at) === date && localTime(at) === time) return at;
	}
	return new Date(naive);
}

export function niceDate(d: string, today = localDate()): string {
	if (d === today) return 'Today';
	if (d === addDays(today, -1)) return 'Yesterday';
	return new Intl.DateTimeFormat('en-GB', {
		timeZone: 'UTC',
		weekday: 'short',
		day: 'numeric',
		month: 'short'
	}).format(new Date(toUtc(d)));
}
