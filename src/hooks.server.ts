import type { Handle } from '@sveltejs/kit/hooks';

const MAX_URL_LENGTH = 2048;
const ALLOWED_METHODS = new Set(['GET', 'HEAD']);

const SECURITY_HEADERS = {
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload'
};

export const handle: Handle = async ({ event, resolve }) => {
	const { request, url } = event;

	if (!ALLOWED_METHODS.has(request.method)) {
		return new Response(null, { status: 405, headers: { Allow: [...ALLOWED_METHODS].join(', ') } });
	}
	if (url.href.length > MAX_URL_LENGTH) {
		return new Response(null, { status: 414 });
	}

	const response = await resolve(event);
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		response.headers.set(name, value);
	}
	return response;
};
