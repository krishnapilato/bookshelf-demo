import { defineEnvVars } from '@sveltejs/kit/env';
import * as v from 'valibot';

/** Empty becomes `undefined`; without Supabase the site serves the mock catalog. */
const optional = <T extends v.GenericSchema<string, string>>(schema: T) =>
	v.pipe(
		v.optional(v.string()),
		v.transform((value) => (value === '' ? undefined : value)),
		v.optional(schema)
	);

export const variables = defineEnvVars({
	SUPABASE_URL: {
		description: 'Supabase project URL (https://<ref>.supabase.co). Unset: mock catalog.',
		schema: optional(v.pipe(v.string(), v.url(), v.startsWith('https://')))
	},
	SUPABASE_PUBLISHABLE_KEY: {
		description:
			'Supabase publishable key (sb_publishable_…). Server-only: the browser talks to the site alone.',
		schema: optional(v.pipe(v.string(), v.startsWith('sb_publishable_')))
	}
});
