import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const localEnv = parseEnv(readFileSync('.env.example', 'utf8'));
