import { describe, expect, it } from 'vitest';
import { age, ageTint, seeded } from './wear.ts';

describe('the age of a book', () => {
	it('grows with the years and stops at very old', () => {
		expect(age(2026, 2026)).toBe(0);
		expect(age(1991, 2026)).toBe(0.5);
		expect(age(1500, 2026)).toBe(1);
		expect(age(2100, 2026)).toBe(0);
		expect(age(null)).toBeGreaterThan(0);
	});

	it('warms the paper without ever making it dark', () => {
		const old = ageTint(1500);
		expect(old.b).toBeLessThan(old.r);
		expect(old.b).toBeGreaterThan(0.7);
	});

	it('marks the same book always in the same way', () => {
		const [a, b] = [seeded('g-1'), seeded('g-1')];
		expect([a(), a(), a()]).toStrictEqual([b(), b(), b()]);
		expect(seeded('g-2')()).not.toBe(seeded('g-1')());
	});
});
