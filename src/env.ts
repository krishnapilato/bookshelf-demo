import { defineEnvVars } from '@sveltejs/kit/env';
import * as v from 'valibot';

/** Vuoto o assente diventa `undefined`: senza Supabase il sito usa il catalogo finto. */
const optional = <T extends v.GenericSchema<string, string>>(schema: T) =>
	v.pipe(
		v.optional(v.string()),
		v.transform((value) => (value === '' ? undefined : value)),
		v.optional(schema)
	);

export const variables = defineEnvVars({
	SUPABASE_URL: {
		description: 'Indirizzo del progetto Supabase (https://<ref>.supabase.co). Assente: catalogo finto.',
		schema: optional(v.pipe(v.string(), v.url(), v.startsWith('https://')))
	},
	SUPABASE_PUBLISHABLE_KEY: {
		description:
			'Chiave pubblica di Supabase (sb_publishable_…). Resta sul server: il browser parla solo con il sito.',
		schema: optional(v.pipe(v.string(), v.startsWith('sb_publishable_')))
	}
});
