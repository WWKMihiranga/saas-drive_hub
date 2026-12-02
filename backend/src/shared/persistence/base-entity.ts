/**
 * Common columns for mutable tables: time-ordered UUIDv7 primary key, audit timestamps and an
 * optimistic-lock version (BaseEntity of the Java backend). created_at / updated_at come from the
 * application clock (Spring Data auditing); updated_at moves whenever a flush updates the row, and
 * every update checks and increments `version` (409 stale-version on a lost update).
 */
import type { Instant } from '@js-joda/core';
import { auditClock } from '../time/time.js';
import { Col, type Property } from './entity.js';
import { uuidv7 } from './uuid.js';

export abstract class BaseEntity {
  id: string;
  createdAt: Instant;
  updatedAt: Instant;
  version!: number;

  /** Runs only for new entities: rows loaded from the database are hydrated without it. */
  constructor() {
    this.id = uuidv7();
    const now = auditClock.current.instant();
    this.createdAt = now;
    this.updatedAt = now;
    this.version = 0;
  }
}

/** Property mappings of {@link BaseEntity}, spread into each entity definition. */
export function baseProperties(): Record<string, Property> {
  return {
    id: { ...Col.plain, primary: true },
    createdAt: Col.instant,
    updatedAt: { ...Col.instant, onUpdate: true },
    version: Col.version,
  };
}
