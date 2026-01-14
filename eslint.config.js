import eslint from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', '*.config.js']
  },
  // Source files configuration - with type-aware rules
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        project: './tsconfig.json'
      }
    },
    plugins: {
      '@typescript-eslint': tseslint
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      // T040: Enable explicit-function-return-type for src files (warn)
      '@typescript-eslint/explicit-function-return-type': ['warn', {
        allowExpressions: true,
        allowTypedFunctionExpressions: true,
        allowHigherOrderFunctions: true,
        allowDirectConstAssertionInArrowFunctions: true
      }],
      // T040: Add no-console rule - console only allowed in logger module
      'no-console': 'error',
      // T040: Type-aware rules
      '@typescript-eslint/strict-boolean-expressions': ['warn', {
        allowString: true,
        allowNumber: true,
        allowNullableObject: true,
        allowNullableBoolean: true,
        allowNullableString: true,
        allowNullableNumber: false,
        allowAny: false
      }],
      '@typescript-eslint/no-floating-promises': 'error'
    }
  },
  // Logger module - allow console usage
  {
    files: ['src/lib/logger.ts'],
    rules: {
      'no-console': 'off'
    }
  },
  // CLI module - allow console for user-facing output
  {
    files: ['src/cli/**/*.ts'],
    rules: {
      'no-console': 'off'
    }
  },
  // Test files configuration
  {
    files: ['tests/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module'
      }
    },
    plugins: {
      '@typescript-eslint': tseslint
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      // Tests don't need explicit return types (callbacks, etc.)
      '@typescript-eslint/explicit-function-return-type': 'off',
      // Tests may use console for debugging
      'no-console': 'off'
    }
  }
];
