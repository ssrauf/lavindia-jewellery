export default [
  {
    ignores: [
      "dist/**",
      "**/node_modules/**",
      ".test-build/**",
      "tests/e2e/**",
    ],
  },
  {
    files: ["**/*.mjs", "**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    rules: {
      "no-dupe-keys": "error",
      "no-duplicate-case": "error",
      "no-const-assign": "error",
      "no-unreachable": "error",
      "valid-typeof": "error",
    },
  },
];
