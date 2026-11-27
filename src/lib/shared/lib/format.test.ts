import { describe, expect, it } from 'vitest';
import { formatClock, formatMinutes } from './format.ts';

describe('time formatting', () => {
	it('formats minutes', () => {
		expect(formatMinutes(5)).toBe('5m');
		expect(formatMinutes(65)).toBe('1h 05m');
	});

	it('formats a running clock', () => {
		expect(formatClock(0)).toBe('0:00');
		expect(formatClock(125_000)).toBe('2:05');
		expect(formatClock(3_723_000)).toBe('1:02:03');
		expect(formatClock(-5)).toBe('0:00');
	});
});
