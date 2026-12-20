import globals from '/tmp/lint/node_modules/globals/index.js';
export default [{ files: ['**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } }, rules: { 'no-undef': 'error', 'no-unused-vars': 'warn' } }];
