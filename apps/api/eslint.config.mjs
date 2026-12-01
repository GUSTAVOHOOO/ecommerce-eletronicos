import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'var/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      // PostgresQueryRunner devolve [raw.rows, raw.rowCount] para UPDATE/DELETE, mesmo com RETURNING.
      'no-restricted-syntax': [
        'error',
        ...[
          String.raw`Literal[value=/^\s*(UPDATE|DELETE)\b[\s\S]*RETURNING/i]`,
          String.raw`TemplateLiteral[quasis.0.value.raw=/^\s*(UPDATE|DELETE)\b/i]:has(TemplateElement[value.raw=/RETURNING/i])`,
        ].map((selector) => ({
          selector,
          message:
            'UPDATE/DELETE ... RETURNING em query() devolve [linhas, contagem] no TypeORM; use WITH x AS (...) SELECT ... FROM x',
        })),
      ],
    },
  },
);
