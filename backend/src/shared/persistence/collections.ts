/**
 * Element collections (@ElementCollection in the Java entities): lists kept in their own table
 * (school_language, instructor_class, event_focus...). The arrays live on the entity; this keeps a
 * hidden per-instance state of whether they were loaded and which ones changed, and turns changed
 * ones into the delete + insert writes {@link Db} runs on flush.
 */
import type { CollectionWrite } from './db.js';

const STATE = Symbol('collections');

interface State {
  loaded: boolean;
  dirty: Set<string>;
}

function state(entity: object): State {
  const e = entity as { [STATE]?: State };
  if (!e[STATE]) Object.defineProperty(e, STATE, { value: { loaded: false, dirty: new Set() }, enumerable: false, writable: true });
  return e[STATE]!;
}

export function collectionsLoaded(entity: object): boolean {
  return state(entity).loaded;
}

export function markCollectionsLoaded(entity: object) {
  state(entity).loaded = true;
}

export function markDirty(entity: object, name: string) {
  const s = state(entity);
  s.loaded = true;
  s.dirty.add(name);
}

/** Collects the writes for the dirty collections (named as in `specs`) and clears the flags. */
export function takeWrites(entity: object, specs: Record<string, () => CollectionWrite>): CollectionWrite[] {
  const s = state(entity);
  const out: CollectionWrite[] = [];
  for (const name of s.dirty) out.push(specs[name]());
  s.dirty.clear();
  return out;
}

/** `?, ?, ?` for an IN list. */
export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(', ');
}
