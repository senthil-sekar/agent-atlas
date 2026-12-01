import { createRequire } from 'node:module';

// Resolves to the package root from both src/ (tests) and dist/ (published), so the reported version can't drift from package.json.
export const VERSION: string = (createRequire(import.meta.url)('../package.json') as { version: string }).version;
