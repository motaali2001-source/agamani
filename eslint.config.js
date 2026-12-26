import js from "@eslint/js";
import globals from "globals";
import hooks from "eslint-plugin-react-hooks";

const SERVER = [
    "lib/**/*.js",
    "api/**/*.js",
    "tests/**/*.{js,mjs}",
    "tools/**/*.{js,mjs}",
    "eslint.config.js",
    "vite.config.js"
  ],
  SCREENS = ["web/**/*.{js,jsx}"]; // .jsx has to be named here, or ESLint skips those files

export default [
  { ignores: ["dist/**", "node_modules/**", "web/public/**"] },
  { files: [...SERVER, ...SCREENS], ...js.configs.recommended },
  {
    files: [...SERVER, ...SCREENS],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } }
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      "no-control-regex": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      eqeqeq: ["error", "smart"],
      "prefer-const": "error"
    }
  },
  { files: SERVER, languageOptions: { globals: globals.node } },
  { files: ["tests/flows/*.mjs", "tests/live/*.mjs"], languageOptions: { globals: globals.browser } }, // some lines run inside the page
  {
    files: SCREENS,
    languageOptions: { globals: { ...globals.browser, ...globals.serviceworker } },
    plugins: { "react-hooks": hooks },
    rules: { "react-hooks/rules-of-hooks": "error" }
  }
];
