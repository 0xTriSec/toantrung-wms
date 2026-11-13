module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: 'tsconfig.json',
    tsconfigRootDir: __dirname,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint/eslint-plugin'],
  extends: ['plugin:@typescript-eslint/recommended', 'prettier'],
  root: true,
  env: { node: true, jest: true },
  ignorePatterns: ['.eslintrc.js', 'dist', 'test'],
  rules: { '@typescript-eslint/no-explicit-any': 'off' },
  overrides: [
    {
      // Chỉ siết vùng ai-assistant: không import auth, user, config trực tiếp.
      files: ['src/modules/ai-assistant/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['**/modules/auth/*', '**/modules/user-role/*'],
                message:
                  'ai-assistant khong duoc import auth/user-role. Dung decorator, CurrentUser hoac ports chi-doc.',
              },
              {
                group: ['**/config/configuration'],
                message: 'ai-assistant khong import truc tiep configuration. Dung ConfigService.',
              },
            ],
          },
        ],
      },
    },
  ],
};
