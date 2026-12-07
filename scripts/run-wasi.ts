// Runs a cargo-built WASI program (physics tests and generator) with no filesystem or environment access.
import { readFile } from 'node:fs/promises';
import { argv, exit } from 'node:process';
import { WASI } from 'node:wasi';

const [, , program = '', ...args] = argv;
const wasi = new WASI({ version: 'preview1', args: [program, ...args], env: {}, preopens: {} });
const { instance } = await WebAssembly.instantiate(
	await readFile(program),
	wasi.getImportObject() as WebAssembly.Imports
);
exit(wasi.start(instance));
