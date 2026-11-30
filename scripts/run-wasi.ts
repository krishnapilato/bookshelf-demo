// Esegue un programma WASI compilato da cargo (prove e generatore della fisica), senza dargli file né variabili.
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
