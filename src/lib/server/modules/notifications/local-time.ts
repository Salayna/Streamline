/** YYYY-MM-DD of an instant in a time zone. */
export const localDay = (ms: number, timeZone: string): string =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(new Date(ms));

export const minutesOf = (hhmm: string): number =>
	Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Minutes since midnight of an instant in a time zone. */
export const localMinutes = (ms: number, timeZone: string): number =>
	minutesOf(
		new Intl.DateTimeFormat('en-GB', {
			timeZone,
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		}).format(new Date(ms))
	);

/** The day after a YYYY-MM-DD day. */
export const nextDay = (day: string): string =>
	new Date(Date.parse(`${day}T00:00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
