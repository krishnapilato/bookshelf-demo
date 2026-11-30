import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { handle } from './hooks.server.ts';

function call(method: string, path: string, headers: Record<string, string> = {}) {
	const url = new URL(path, 'https://biblioteca.example');
	const event = { request: new Request(url, { method, headers }), url } as RequestEvent;
	const resolve = vi.fn(() => Promise.resolve(new Response('ok')));
	return { response: handle({ event, resolve }), resolve };
}

describe('handle', () => {
	it('adds the security headers to every page', async () => {
		const response = await call('GET', '/').response;
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(response.headers.get('X-Frame-Options')).toBe('DENY');
		expect(response.headers.get('Strict-Transport-Security')).toContain('max-age=63072000');
		expect(response.headers.get('Permissions-Policy')).toContain('camera=()');
	});

	it('refuses methods the site never uses, without running the app', async () => {
		for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
			const { response, resolve } = call(method, '/');
			expect((await response).status, method).toBe(405);
			expect(resolve).not.toHaveBeenCalled();
		}
	});

	it('refuses oversized URLs', async () => {
		expect((await call('GET', `/?q=${'a'.repeat(2100)}`).response).status).toBe(414);
	});
});
