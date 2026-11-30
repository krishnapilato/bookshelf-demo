import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

interface Model {
	meshes: { primitives: { indices: number; attributes: Record<string, number> }[] }[];
	accessors: { count: number }[];
	materials: { name: string }[];
	images?: unknown[];
}

test.each([
	{ name: 'book', bytes: 700_000, triangles: 9000, parts: 9 },
	{ name: 'book-shelf', bytes: 160_000, triangles: 2500, parts: 5 }
])('$name stays within the web geometry and download budgets', ({ name, bytes: most, triangles, parts }) => {
	const bytes = readFileSync(new URL(`../../../static/models/${name}.glb`, import.meta.url));
	expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
	expect(bytes.length).toBeLessThan(most);
	const model = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as Model;
	const primitives = model.meshes.flatMap((mesh) => mesh.primitives);
	expect(primitives).toHaveLength(parts);
	const triangleCount = primitives.reduce((sum, part) => {
		const accessor = model.accessors[part.indices];
		if (!accessor) throw new Error(`Missing index accessor ${String(part.indices)}`);
		return sum + accessor.count / 3;
	}, 0);
	expect(triangleCount).toBeLessThan(triangles);
	expect(model.materials.map((material) => material.name).sort()).toEqual([
		'Cover',
		'CoverPrint',
		'Endpaper',
		'Label',
		'Pages'
	]);
	expect(model.images ?? []).toHaveLength(0);
	for (const primitive of primitives) {
		expect(primitive.attributes).toHaveProperty('NORMAL');
		expect(primitive.attributes).toHaveProperty('TEXCOORD_0');
		// Ombre di contatto e spigoli consumati.
		expect(primitive.attributes).toHaveProperty('COLOR_0');
	}
});
