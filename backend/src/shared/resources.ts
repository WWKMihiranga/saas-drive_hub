import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The project's resources/ folder (templates, OpenAPI document, demo catalogue); same from src/ and dist/. */
export function resourcesDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../resources');
}
