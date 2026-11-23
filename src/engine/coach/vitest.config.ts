import { defineConfig, mergeConfig } from 'vitest/config';
import repositoryConfig from '../../../vitest.config';

// The repository config only discovers tests under tests/. Keep this task's
// colocated tests discoverable without changing the repository-wide config.
export default mergeConfig(repositoryConfig, defineConfig({
  test: {
    include: ['src/engine/coach/*.test.ts'],
  },
}));
