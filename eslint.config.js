import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default defineConfig(
	{
		ignores: [
			'.svelte-kit/',
			'build/',
			'demo/build/',
			'**/.svelte-kit/',
			'.vercel/',
			'node_modules/',
			'playwright-report/',
			'test-results/',
			'.size-limit/'
		]
	},
	js.configs.recommended,
	ts.configs.strictTypeChecked,
	ts.configs.stylisticTypeChecked,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.svelte']
			}
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: { parserOptions: { parser: ts.parser } }
	},
	{
		rules: {
			eqeqeq: ['error', 'always'],
			'no-console': 'error',
			'no-implicit-coercion': 'error',
			'no-param-reassign': 'error',
			'object-shorthand': 'error',
			complexity: ['error', 12],
			'max-depth': ['error', 3],
			'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
			'@typescript-eslint/consistent-type-imports': 'error',
			'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
			'@typescript-eslint/explicit-module-boundary-types': 'error',
			'@typescript-eslint/no-non-null-assertion': 'error',
			'@typescript-eslint/switch-exhaustiveness-check': 'error',
			'svelte/block-lang': ['error', { script: 'ts', style: null }],
			'svelte/no-at-html-tags': 'error',
			'svelte/no-target-blank': 'error',
			'svelte/require-each-key': 'error',
			'svelte/valid-compile': 'error'
		}
	},
	{
		files: ['**/*.svelte'],
		rules: { 'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }] }
	},
	{
		files: ['src/lib/report.ts'],
		rules: { 'no-console': 'off' }
	},
	{
		files: ['*.config.*', 'e2e/**'],
		rules: { 'max-lines': 'off' }
	}
);
