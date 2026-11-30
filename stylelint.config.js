/** @type {import('stylelint').Config} */
export default {
	extends: ['stylelint-config-standard'],
	ignoreFiles: ['build/**', '.svelte-kit/**', 'src/lib/styles/modernist.css'],
	overrides: [{ files: ['**/*.svelte'], customSyntax: 'postcss-html' }],
	rules: {
		'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global'] }],
		'declaration-no-important': true,
		'color-named': 'never',
		'max-nesting-depth': 2,
		'selector-max-id': 0,
		'property-no-vendor-prefix': [
			true,
			{ ignoreProperties: ['backdrop-filter', 'mask-image', 'box-orient', 'line-clamp'] }
		],
		'value-no-vendor-prefix': [true, { ignoreValues: ['box'] }]
	}
};
