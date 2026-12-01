import base from './eslint.gym.config.mjs';

// Apply the same established rules to all application source and Prisma seed code.
export default [
  { ignores: ['**/node_modules/**', 'dist/**', 'backend/dist/**', '.pnpm-store/**', 'artifacts/**'] },
  { ...base[0], files: ['src/**/*.{ts,tsx}', 'backend/src/**/*.ts', 'backend/prisma/**/*.ts'] },
];
