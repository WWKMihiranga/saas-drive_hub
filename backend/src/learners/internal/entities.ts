import type { Instant, LocalDate } from '@js-joda/core';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { PhoneNumbers } from '../../shared/domain/domain.js';
import { WITHHELD, type StudentRecord } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

export class Student extends BaseEntity {
  userId: string | null = null;
  name!: string;
  nicEncrypted: Buffer | null = null;
  nicHash: string | null = null;
  nicMasked: string | null = null;
  dob: LocalDate | null = null;
  phone!: string;
  email: string | null = null;
  language!: string;
  gender: string | null = null;
  town!: string;
  anonymisedAt: Instant | null = null;

  static create(name: string, dob: LocalDate | null, phone: string, email: string | null, language: string, gender: string | null, town: string | null): Student {
    const s = new Student();
    s.name = name;
    s.dob = dob;
    s.phone = phone;
    s.email = email;
    s.language = language;
    s.gender = gender;
    s.town = town == null ? '' : town;
    return s;
  }

  /** Corrected details; each null argument stays as it is. */
  update(name: string | null, dob: LocalDate | null, phone: string | null, language: string | null, gender: string | null, town: string | null) {
    if (name != null) this.name = name;
    if (dob != null) this.dob = dob;
    if (phone != null) this.phone = phone;
    if (language != null) this.language = language;
    if (gender != null) this.gender = gender === '' ? null : gender;
    if (town != null) this.town = town;
  }

  setNic(encrypted: Buffer, hash: string, masked: string) {
    this.nicEncrypted = encrypted;
    this.nicHash = hash;
    this.nicMasked = masked;
  }

  hasNic(): boolean {
    return this.nicHash != null;
  }

  linkUser(userId: string) {
    if (this.userId == null) this.userId = userId;
  }

  anonymised(): boolean {
    return this.anonymisedAt != null;
  }

  /**
   * Account deletion: erases everything that identifies the person. The row stays because
   * enrolments and payments (kept by law) point at it. The phone becomes a unique placeholder
   * so the real number can register again.
   */
  anonymise(now: Instant) {
    this.name = 'Deleted student';
    this.nicEncrypted = null;
    this.nicHash = null;
    this.nicMasked = null;
    this.dob = null;
    this.phone = 'del-' + this.id.replace(/-/g, '').substring(0, 12);
    this.email = null;
    this.gender = null;
    this.town = '';
    this.userId = null;
    this.anonymisedAt = now;
  }

  toRecord(g: Guardian | null): StudentRecord {
    if (this.anonymisedAt != null) {
      return { id: this.id, userId: null, name: this.name, nicMasked: WITHHELD, dob: null, phone: WITHHELD, email: null, language: this.language, gender: null, town: '', guardian: null };
    }
    return {
      id: this.id,
      userId: this.userId,
      name: this.name,
      nicMasked: this.nicMasked,
      dob: this.dob,
      phone: PhoneNumbers.display(this.phone),
      email: this.email,
      language: this.language,
      gender: this.gender,
      town: this.town,
      guardian: g == null ? null : { name: g.name, phone: PhoneNumbers.display(g.phone), relation: g.relation },
    };
  }
}

export const StudentSchema = defineEntity(Student, 'student', {
  ...baseProperties(),
  userId: Col.plain,
  name: Col.plain,
  nicEncrypted: Col.bytes,
  nicHash: Col.plain,
  nicMasked: Col.plain,
  dob: Col.date,
  phone: Col.plain,
  email: Col.plain,
  language: Col.plain,
  gender: Col.plain,
  town: Col.plain,
  anonymisedAt: Col.instant,
});

/** Parent or guardian of a student under 18 (one per student). No auditing: timestamps set here. */
export class Guardian {
  studentId!: string;
  name!: string;
  phone!: string;
  relation!: string;
  userId: string | null = null;
  createdAt!: Instant;
  updatedAt!: Instant;
  version = 0;

  static create(studentId: string, name: string, phone: string, relation: string, now: Instant): Guardian {
    const g = new Guardian();
    g.studentId = studentId;
    g.name = name;
    g.phone = phone;
    g.relation = relation;
    g.createdAt = now;
    g.updatedAt = now;
    return g;
  }

  update(name: string, phone: string, relation: string, now: Instant) {
    this.name = name;
    this.phone = phone;
    this.relation = relation;
    this.updatedAt = now;
  }
}

export const GuardianSchema = defineEntity(Guardian, 'guardian', {
  studentId: { ...Col.plain, primary: true },
  name: Col.plain,
  phone: Col.plain,
  relation: Col.plain,
  userId: Col.plain,
  createdAt: Col.instant,
  updatedAt: Col.instant,
  version: Col.version,
});
