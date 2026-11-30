/**
 * Rigenera il libro e il legno con Blender (modalità senza interfaccia).
 * Blender si cerca in $BLENDER, poi nel PATH, poi nelle cartelle di installazione standard.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Ogni programma di Blender e i file che produce. */
const BUILDS = [
	['blender/book.py', 'static/models/book.glb'],
	['blender/book.py', 'static/models/book-shelf.glb', '--shelf'],
	['blender/wood.py', 'src/lib/shelf3d/wood/wood-top.webp', 'src/lib/shelf3d/wood/wood-front.webp']
] as const;

function installedOnWindows(): string | undefined {
	const root = join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Blender Foundation');
	if (!existsSync(root)) return undefined;
	const newest = readdirSync(root).toSorted().at(-1);
	return newest ? join(root, newest, 'blender.exe') : undefined;
}

function findBlender(): string {
	const candidates = [process.env['BLENDER'], 'blender', installedOnWindows()];
	for (const candidate of candidates) {
		if (!candidate) continue;
		try {
			execFileSync(candidate, ['--version'], { stdio: 'ignore' });
			return candidate;
		} catch {
			continue;
		}
	}
	throw new Error('Blender non trovato: installalo o indica il percorso in BLENDER.');
}

const blender = findBlender();
for (const [script, ...outputs] of BUILDS) {
	execFileSync(blender, ['-b', '--factory-startup', '-P', script, '--', ...outputs], { stdio: 'inherit' });
}
