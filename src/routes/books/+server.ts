import { hasCriteria, readCriteria } from '#lib/catalog/criteria.ts';
import { searchCatalog } from '#lib/server/catalog.ts';
import type { RequestHandler } from './$types';

const MAX_OFFSET = 20_000;
const headers = { 'cache-control': 'public, max-age=60' };

export const GET: RequestHandler = async ({ url }) => {
	const criteria = readCriteria(url.searchParams);
	const from = Number.parseInt(url.searchParams.get('from') ?? '0', 10);
	const offset = Number.isFinite(from) ? Math.min(Math.max(from, 0), MAX_OFFSET) : 0;
	if (!hasCriteria(criteria)) return Response.json({ books: [], total: 0 }, { headers });
	return Response.json(await searchCatalog(criteria, offset), { headers });
};
