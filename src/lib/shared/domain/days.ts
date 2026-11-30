export const HOURS_PER_DAY = 8;

export const exactDays = (minutes: number) => minutes / (HOURS_PER_DAY * 60);

/** Billed in half days, rounded up. Apply to a total, not to each task. */
export const billableDays = (minutes: number) => Math.ceil(exactDays(minutes) * 2) / 2;
