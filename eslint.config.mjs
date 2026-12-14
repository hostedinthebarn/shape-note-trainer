// ESLint flat config (rules/coding.md, GEN-392). `npm run lint` runs the typecheck, then this; the Guards
// workflow's Lint job runs `npm run lint`. ESLint's and typescript-eslint's recommended sets, as cookoffchamps.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["public/**", "node_modules/**", ".wrangler/**", "packets/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // `_name` marks an argument or binding as deliberately unused.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
    },
  },
  { files: ["src/**/*.ts"], languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  { files: ["*.mjs", "scripts/**/*.mjs", "dev/**/*.mjs"], languageOptions: { globals: globals.node } },
  { files: ["dev/**/*.js", "static/**/*.js"], languageOptions: { globals: globals.browser } },
  // The service worker; build.mjs replaces __FILES__ with the precache list.
  { files: ["src/shell/sw.template.js"], languageOptions: { globals: { ...globals.serviceworker, __FILES__: "readonly" } } },
);
