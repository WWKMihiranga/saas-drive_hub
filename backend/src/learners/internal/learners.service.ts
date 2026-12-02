import { Injectable, type OnModuleInit } from '@nestjs/common';
import { LocalDate, ZoneOffset, type Instant } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { AppClock } from '../../shared/time/time.js';
import { Events } from '../../shared/events.js';
import { ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { isBlank, JS, PhoneNumbers, strip } from '../../shared/domain/domain.js';
import { uuid4 } from '../../shared/persistence/uuid.js';
import { Memberships, PhoneVerified } from '../../identity/api.js';
import { Learners, withheld, type NewStudent, type PersonalData, type StudentChanges, type StudentRecord } from '../api.js';
import { Guardian, Student, GuardianSchema, StudentSchema } from './entities.js';
import { NicProtector } from './nic-protector.js';
import { ConsentStore, DataRequests } from './stores.js';

const NIC_FORMAT = /^(\d{9}[vVxX]|\d{12})$/;

@Injectable()
export class JpaLearners extends Learners implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly nic: NicProtector,
    private readonly memberships: Memberships,
    private readonly clock: AppClock,
    private readonly consents: ConsentStore,
    private readonly requests: DataRequests,
    private readonly events: Events,
  ) {
    super();
  }

  onModuleInit() {
    this.events.on(PhoneVerified, (e) => this.onPhoneVerified(e));
  }

  async studentById(id: string): Promise<Student | null> {
    return this.db.repo(StudentSchema).findUnique(id);
  }

  async guardianOf(studentId: string): Promise<Guardian | null> {
    return this.db.repo(GuardianSchema).findFirst({ where: { studentId } });
  }

  /** SELECT ... FOR UPDATE on the student row. */
  async lockStudent(id: string): Promise<Student | null> {
    const rows = await this.db.query('SELECT id FROM student WHERE id = ?::uuid FOR UPDATE', [id]);
    if (rows.length === 0) return null;
    return this.studentById(id);
  }

  async findOrCreate(d: NewStudent): Promise<string> {
    return this.db.tx(async () => {
      const nicHash = d.nic == null || isBlank(d.nic) ? null : this.nic.hash(d.nic);
      let student = await this.db.repo(StudentSchema).findFirst({ where: { phone: d.phone } });
      if (nicHash != null) {
        const byNic = await this.db.repo(StudentSchema).findFirst({ where: { nicHash } });
        if (byNic && (student == null || byNic.id !== student.id)) throw new ConflictException('nic-in-use', 'That NIC is already registered with another mobile number.');
      }
      if (student == null) {
        student = this.db.persist(Student.create(strip(d.name), d.dob, d.phone, d.email, d.language, d.gender, d.town));
        if (d.guardian != null) {
          this.db.persist(Guardian.create(student.id, d.guardian.name, d.guardian.phone, d.guardian.relation, this.clock.instant()));
          const m = PhoneNumbers.normalizeMobile(d.guardian.phone);
          if (m !== null) await this.memberships.grantGuardian(m, d.guardian.name, student.id);
        }
      }
      if (nicHash != null && !student.hasNic()) student.setNic(this.nic.encrypt(d.nic!), nicHash, NicProtector.mask(d.nic!));
      if (d.userId != null) await this.link(student, d.userId);
      return student.id;
    });
  }

  async update(studentId: string, c: StudentChanges): Promise<StudentRecord> {
    return this.db.tx(async () => {
      const s = await this.db.repo(StudentSchema).findUnique(studentId);
      if (!s || s.anonymised()) throw new NotFoundException('student', studentId);
      let name: string | null = null;
      if (c.name != null) {
        name = strip(c.name).replace(new RegExp(`${JS}+`, 'g'), ' ');
        if (name === '' || name.length > 120) throw new InvalidParameterException('name', 'Enter the full name as on the NIC.');
      }
      // LocalDate.now(clock): the clock is UTC, so this is the UTC date.
      const todayUtc = LocalDate.ofInstant(this.clock.instant(), ZoneOffset.UTC);
      if (c.dob != null && (c.dob.isAfter(todayUtc.minusYears(15)) || c.dob.isBefore(todayUtc.minusYears(100)))) throw new InvalidParameterException('dob', 'Check the date of birth.');
      let phone: string | null = null;
      if (c.phone != null) {
        phone = PhoneNumbers.normalizeMobile(c.phone);
        if (phone === null) throw new InvalidParameterException('phone', 'Enter a mobile number, for example 077 123 4567.');
        if (phone !== s.phone) {
          if (s.userId != null) throw new ConflictException('phone-linked', 'This student signs in with their number. They change it from their own app.');
          if (await this.db.repo(StudentSchema).findFirst({ where: { phone } })) throw new ConflictException('phone-in-use', 'Another student already uses that number.');
        }
      }
      if (c.language != null && !['si', 'ta', 'en'].includes(c.language)) throw new InvalidParameterException('language', 'Choose Sinhala, Tamil or English.');
      if (c.gender != null && !['', 'female', 'male'].includes(c.gender)) throw new InvalidParameterException('gender', 'Choose female, male or not given.');
      const town = c.town == null ? null : strip(c.town);
      if (town != null && town.length > 80) throw new InvalidParameterException('town', 'Keep the town under 80 characters.');
      if (c.nic != null && !isBlank(c.nic)) {
        const raw = strip(c.nic);
        if (!NIC_FORMAT.test(raw)) throw new InvalidParameterException('nic', 'Enter the NIC: 12 digits, or 9 digits and V.');
        const hash = this.nic.hash(raw);
        const other = await this.db.repo(StudentSchema).findFirst({ where: { nicHash: hash } });
        if (other && other.id !== studentId) throw new ConflictException('nic-in-use', 'That NIC is already registered with another mobile number.');
        s.setNic(this.nic.encrypt(raw), hash, NicProtector.mask(raw));
      }
      s.update(name, c.dob, phone, c.language, c.gender, town);
      if (c.language != null && s.userId != null) await this.memberships.setLocale(s.userId, c.language);
      if (c.removeGuardian || c.guardian != null) {
        const current = await this.guardianOf(studentId);
        if (current != null) {
          const m = PhoneNumbers.normalizeMobile(current.phone);
          if (m !== null) await this.memberships.revokeGuardian(m, studentId);
        }
        if (c.guardian == null) {
          if (current != null) this.db.remove(current);
        } else {
          const g = c.guardian;
          const gName = g.name == null ? '' : strip(g.name);
          const gPhone = PhoneNumbers.normalizeMobile(g.phone == null ? '' : g.phone);
          if (gPhone === null) throw new InvalidParameterException('guardianPhone', "Enter the guardian's mobile number.");
          if (gName === '' || gName.length > 120) throw new InvalidParameterException('guardianName', "Enter the guardian's name.");
          const relation = g.relation == null || isBlank(g.relation) ? 'Guardian' : strip(g.relation);
          if (relation.length > 30) throw new InvalidParameterException('guardianRelation', 'Keep the relation short, for example Father.');
          if (current == null) this.db.persist(Guardian.create(studentId, gName, gPhone, relation, this.clock.instant()));
          else current.update(gName, gPhone, relation, this.clock.instant());
          await this.memberships.grantGuardian(gPhone, gName, studentId);
        }
      }
      await this.db.flush();
      return s.toRecord(await this.guardianOf(studentId));
    });
  }

  /** A walk-in student (or anyone enrolled by phone) claims their profile by signing in with that phone. */
  private async onPhoneVerified(e: PhoneVerified) {
    await this.db.tx(async () => {
      const s = await this.db.repo(StudentSchema).findFirst({ where: { phone: e.phone } });
      if (s) await this.link(s, e.userId);
    });
  }

  private async link(s: Student, userId: string) {
    if (s.userId != null && s.userId !== userId) return; // already claimed by another account; keep the first owner
    s.linkUser(userId);
    await this.memberships.grantStudent(userId, s.id);
    await this.memberships.nameIfUnnamed(userId, s.name);
  }

  async byId(id: string): Promise<StudentRecord | null> {
    return this.db.tx(
      async () => {
        const s = await this.db.repo(StudentSchema).findUnique(id);
        return s ? s.toRecord(await this.guardianOf(id)) : null;
      },
      { readOnly: true },
    );
  }

  async byIds(ids: Iterable<string>): Promise<StudentRecord[]> {
    const list = [...ids];
    if (list.length === 0) return [];
    return this.db.tx(
      async () => {
        const gs = new Map((await this.db.repo(GuardianSchema).findMany({ where: { studentId: { in: list } } })).map((g) => [g.studentId, g]));
        // findAllById: rows in primary-key order, as MySQL (InnoDB) returned an IN list.
        return (await this.db.repo(StudentSchema).findMany({ where: { id: { in: list } }, orderBy: [{ id: 'asc' }] })).map((s) => s.toRecord(gs.get(s.id) ?? null));
      },
      { readOnly: true },
    );
  }

  async lock(studentId: string): Promise<void> {
    await this.db.tx(async () => {
      if (!(await this.lockStudent(studentId))) throw new NotFoundException('student', studentId);
    });
  }

  async forSchool(ids: Iterable<string>, schoolId: string): Promise<StudentRecord[]> {
    const list = [...new Set(ids)];
    if (list.length === 0) return [];
    return this.db.tx(
      async () => {
        const sharing = await this.consents.latestForSchool(list, schoolId);
        return (await this.byIds(list)).map((r) => (sharing.get(r.id) ?? true ? r : withheld(r)));
      },
      { readOnly: true },
    );
  }

  async sharesWith(studentId: string, schoolId: string): Promise<boolean> {
    return this.db.tx(async () => (await this.consents.latestForSchool([studentId], schoolId)).get(studentId) ?? true, { readOnly: true });
  }

  async sharingOf(studentId: string): Promise<Map<string, boolean>> {
    return this.db.tx(async () => this.consents.latestOfStudent(studentId), { readOnly: true });
  }

  async personalData(studentId: string): Promise<PersonalData> {
    return this.db.tx(
      async () => {
        const s = await this.db.repo(StudentSchema).findUnique(studentId);
        if (!s) throw new NotFoundException('student', studentId);
        const r = s.toRecord(await this.guardianOf(studentId));
        const fullNic = s.nicEncrypted == null ? null : this.nic.decrypt(s.nicEncrypted);
        return {
          id: r.id,
          name: r.name,
          nic: fullNic,
          dob: r.dob,
          phone: r.phone,
          email: r.email,
          language: r.language,
          gender: r.gender,
          town: r.town,
          guardian: r.guardian,
          consents: await this.consents.historyOf(studentId),
          requests: await this.requests.of(studentId),
        };
      },
      { readOnly: true },
    );
  }

  async recordExport(studentId: string): Promise<void> {
    await this.db.tx(async () => this.requests.recordExport(studentId));
  }

  async deletionDue(studentId: string): Promise<Instant | null> {
    return this.db.tx(async () => this.requests.pendingDeletion(studentId), { readOnly: true });
  }

  async grantConsent(studentId: string, schoolId: string): Promise<void> {
    await this.db.tx(async () => {
      await this.db.flush(); // a student created in this transaction must reach the database first
      await this.db.update('INSERT INTO consent (id, student_id, school_id, granted_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?)', [uuid4(), studentId, schoolId, this.clock.instant()]);
    });
  }
}
