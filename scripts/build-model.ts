/** Rebuilds the book, wood and icons with headless Blender, found via $BLENDER, PATH, or the default install folder. */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Each Blender script and the files it produces. */
const BUILDS = [
	['blender/book.py', 'static/models/book.glb'],
	['blender/book.py', 'static/models/book-shelf.glb', '--shelf'],
	['blender/wood.py', 'src/lib/shelf3d/wood/oak.webp', 'src/lib/shelf3d/wood/oak-relief.webp'],
	['blender/icons.py', 'src/lib/components/icons/list.webp', 'src/lib/components/icons/shelf.webp']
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
	throw new Error('Blender not found: install it or set BLENDER to its path.');
}

const blender = findBlender();
for (const [script, ...outputs] of BUILDS) {
	execFileSync(blender, ['-b', '--factory-startup', '-P', script, '--', ...outputs], { stdio: 'inherit' });
}
