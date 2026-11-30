/// <reference types="unplugin-icons/types/svelte" />
// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** Il libro aperto: il tasto indietro lo richiude. */
			book?: string;
		}
		// interface Platform {}
	}
}

export {};
