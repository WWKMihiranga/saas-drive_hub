import { Controller, HttpCode, Patch, Put, Req, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import type { Instant, LocalDate } from '@js-joda/core';
import { Post } from '../../shared/web/routing.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { collectionsLoaded, markCollectionsLoaded, markDirty, placeholders, takeWrites } from '../../shared/persistence/collections.js';
import { Db, type CollectionOwner, type CollectionWrite } from '../../shared/persistence/db.js';
import { instantFromDb, localDateFromDb } from '../../shared/persistence/types.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { Roles, type CurrentUser } from '../../shared/security/current-user.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, readBody, V, validate } from '../../shared/web/input.js';
import { squash, VEHICLE_CLASSES, type VehicleClass } from '../../shared/domain/domain.js';
import type { ScheduledJob } from '../../shared/jobs/jobs.js';
import { JobScheduler } from '../../shared/jobs/scheduler.js';
import { SchoolDirectory } from '../../tenancy/api.js';
import { Notifier, Phrase } from '../../notifications/api.js';
import { alert, ownerPhones } from '../../notifications/owner-alerts.js';
import { Fleet, type VehicleView } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

interface Document {
  expiry: LocalDate;
  fileRef: string | null;
  updatedAt: Instant;
}

/** Checked and normalised by FleetService before it reaches the entity. */
export interface VehicleDetails {
  branchId: string | null;
  reg: string | null;
  model: string | null;
  cls: VehicleClass | null;
  transmission: string | null;
  revenueExpiry: LocalDate | null;
  insuranceExpiry: LocalDate | null;
  emissionExpiry: LocalDate | null;
}

export class Vehicle extends BaseEntity implements CollectionOwner {
  schoolId!: string;
  branchId!: string;
  reg!: string;
  model!: string;
  cls!: VehicleClass;
  transmission!: string;
  status!: string;
  maintenanceReason: string | null = null;
  maintenanceSince: LocalDate | null = null;
  /** vehicle_document rows, keyed by doc_type. */
  documents = new Map<string, Document>();

  static create(schoolId: string, d: VehicleDetails, now: Instant): Vehicle {
    const v = new Vehicle();
    v.schoolId = schoolId;
    v.status = 'active';
    v.documents = new Map();
    markCollectionsLoaded(v);
    v.update(d, now);
    return v;
  }

  /** Vehicles page "Add vehicle" / "Edit": details and the three document expiry dates. */
  update(d: VehicleDetails, now: Instant) {
    this.branchId = d.branchId!;
    this.reg = d.reg!;
    this.model = d.model!;
    this.cls = d.cls!;
    this.transmission = d.transmission!;
    this.document('revenue', d.revenueExpiry!, now);
    this.document('insurance', d.insuranceExpiry!, now);
    this.document('emission', d.emissionExpiry!, now);
  }

  private document(type: string, expiry: LocalDate, now: Instant) {
    const current = this.documents.get(type);
    if (current === undefined) {
      this.documents.set(type, { expiry, fileRef: null, updatedAt: now });
      markDirty(this, 'documents');
    } else if (!current.expiry.equals(expiry)) {
      current.expiry = expiry;
      current.updatedAt = now;
      markDirty(this, 'documents');
    }
  }

  /** The demo seeder writes the documents of a new vehicle as they are. */
  setDocuments(docs: Map<string, Document>) {
    this.documents = docs;
    markDirty(this, 'documents');
  }

  takeCollectionWrites(): CollectionWrite[] {
    return takeWrites(this, {
      documents: () => ({
        table: 'vehicle_document',
        ownerColumn: 'vehicle_id',
        ownerId: this.id,
        columns: ['doc_type', 'expiry', 'file_ref', 'updated_at'],
        rows: [...this.documents.entries()].map(([t, d]) => [t, d.expiry, d.fileRef, d.updatedAt]),
      }),
    });
  }

  toView(): VehicleView {
    const e = (t: string) => this.documents.get(t)?.expiry ?? null;
    return { id: this.id, schoolId: this.schoolId, branchId: this.branchId, reg: this.reg, model: this.model, cls: this.cls, transmission: this.transmission, revenueExpiry: e('revenue'), insuranceExpiry: e('insurance'), emissionExpiry: e('emission'), status: this.status, maintenanceReason: this.maintenanceReason, maintenanceSince: this.maintenanceSince };
  }
}

export const VehicleSchema = defineEntity(Vehicle, 'vehicle', {
  ...baseProperties(),
  schoolId: Col.plain,
  branchId: Col.plain,
  reg: Col.plain,
  model: Col.plain,
  cls: Col.plain,
  transmission: Col.plain,
  status: Col.plain,
  maintenanceReason: Col.plain,
  maintenanceSince: Col.date,
});

/** Sri Lankan plates: "WP CAB-4521", "CP 64-1234", "253-4567". Letters, digits, spaces and hyphens. */
const REG = /^[A-Z0-9][A-Z0-9 -]{1,19}$/;

@Injectable()
export class FleetService extends Fleet {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
    private readonly audit: AuditTrail,
    private readonly clock: AppClock,
    private readonly zone: BusinessZone,
  ) {
    super();
  }

  async hydrate(list: Vehicle[]): Promise<Vehicle[]> {
    for (const v of list) this.db.track(v);
    const need = list.filter((v) => !collectionsLoaded(v));
    if (need.length === 0) return list;
    const ids = need.map((v) => v.id);
    const rows = await this.db.query<{ vehicle_id: string; doc_type: string; expiry: string; file_ref: string | null; updated_at: string }>(
      `SELECT vehicle_id, doc_type, expiry, file_ref, updated_at FROM vehicle_document WHERE vehicle_id IN (${placeholders(ids.length)})`,
      ids,
    );
    for (const v of need) {
      v.documents = new Map(rows.filter((r) => r.vehicle_id === v.id).map((r) => [r.doc_type, { expiry: localDateFromDb(r.expiry)!, fileRef: r.file_ref, updatedAt: instantFromDb(r.updated_at)! }]));
      markCollectionsLoaded(v);
    }
    return list;
  }

  private async find(id: string): Promise<Vehicle | null> {
    const v = await this.db.repo(VehicleSchema).findUnique(id);
    if (v) await this.hydrate([v]);
    return v;
  }

  async ofSchool(schoolId: string): Promise<VehicleView[]> {
    return this.db.tx(async () => (await this.hydrate(await this.db.repo(VehicleSchema).findMany({ where: { schoolId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }))).map((v) => v.toView()), { readOnly: true });
  }

  async byId(vehicleId: string): Promise<VehicleView | null> {
    return this.db.tx(async () => (await this.find(vehicleId))?.toView() ?? null, { readOnly: true });
  }

  async lock(vehicleId: string): Promise<void> {
    await this.db.tx(async () => {
      const rows = await this.db.query('SELECT id FROM vehicle WHERE id = ?::uuid FOR UPDATE', [vehicleId]);
      if (rows.length === 0) throw new NotFoundException('vehicle', vehicleId);
      await this.find(vehicleId);
    });
  }

  async retire(schoolId: string, vehicleId: string): Promise<void> {
    await this.db.tx(async () => {
      const v = await this.owned(schoolId, vehicleId);
      if (v.status === 'retired') return;
      v.status = 'retired';
      await this.audit.record('vehicle.retire', 'vehicle', vehicleId, schoolId, {});
    });
  }

  /**
   * Vehicles page: "Maintenance" (with the reason, for the vehicle's history) / "Back in service".
   * Lessons can't be booked in a vehicle under maintenance.
   */
  async setStatus(user: CurrentUser, schoolId: string, vehicleId: string, status: string, reason: string | null = null): Promise<VehicleView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      if (!['active', 'maintenance'].includes(status)) throw new InvalidParameterException('status', 'status must be active or maintenance.');
      const v = await this.owned(schoolId, vehicleId);
      const why = reason == null ? '' : squash(reason);
      if (status === 'maintenance') {
        if (why.length < 3) throw new InvalidParameterException('reason', 'Say why it is off the road, e.g. "Clutch repair".');
        if (why.length > 200) throw new InvalidParameterException('reason', 'Keep the reason to 200 characters.');
        if (v.status !== 'maintenance') v.maintenanceSince = this.zone.dateOf(this.clock.instant());
        v.maintenanceReason = why;
      } else {
        v.maintenanceReason = null;
        v.maintenanceSince = null;
      }
      v.status = status;
      await this.audit.record('vehicle.status', 'vehicle', vehicleId, schoolId, status === 'maintenance' ? { status, reason: why } : { status });
      return v.toView();
    });
  }

  /** Vehicles page "Add vehicle". The office keeps the fleet. A new vehicle starts active. */
  async create(user: CurrentUser, schoolId: string, input: VehicleDetails): Promise<VehicleView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const d = await this.checked(schoolId, input);
      if ((await this.db.repo(VehicleSchema).count({ where: { schoolId, reg: d.reg! } })) > 0) throw duplicate(d.reg!);
      const v = this.db.persist(Vehicle.create(schoolId, d, this.clock.instant()));
      await this.db.flush();
      await this.audit.record('vehicle.create', 'vehicle', v.id, schoolId, { reg: d.reg });
      return v.toView();
    });
  }

  /** Vehicles page "Edit": details, and new expiry dates after a licence or insurance renewal. */
  async update(user: CurrentUser, schoolId: string, vehicleId: string, input: VehicleDetails): Promise<VehicleView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const v = await this.owned(schoolId, vehicleId);
      const d = await this.checked(schoolId, input);
      if ((await this.db.repo(VehicleSchema).count({ where: { schoolId, reg: d.reg!, id: { not: vehicleId } } })) > 0) throw duplicate(d.reg!);
      v.update(d, this.clock.instant());
      await this.audit.record('vehicle.update', 'vehicle', vehicleId, schoolId, { reg: d.reg });
      return v.toView();
    });
  }

  /** Another school's vehicle is "not found" (tenancy convention: 404, not 403). */
  private async owned(schoolId: string, vehicleId: string): Promise<Vehicle> {
    const v = await this.find(vehicleId);
    if (!v || v.schoolId !== schoolId) throw new NotFoundException('vehicle', vehicleId);
    return v;
  }

  private async checked(schoolId: string, d: VehicleDetails): Promise<VehicleDetails> {
    if (d.branchId == null || !(await this.schools.branchesOf([schoolId])).some((b) => b.id === d.branchId)) throw new InvalidParameterException('branchId', 'Choose one of your branches.');
    const reg = d.reg == null ? '' : squash(d.reg).toUpperCase();
    if (!REG.test(reg)) throw new InvalidParameterException('reg', 'Enter the registration number, for example WP CAB-4521.');
    const model = d.model == null ? '' : squash(d.model);
    if (model === '' || model.length > 80) throw new InvalidParameterException('model', 'Enter the make and model (up to 80 characters).');
    if (d.cls == null) throw new InvalidParameterException('cls', 'Choose the vehicle class.');
    if (!['manual', 'auto'].includes(String(d.transmission))) throw new InvalidParameterException('transmission', 'Choose manual or automatic.');
    this.date('revenueExpiry', d.revenueExpiry, 'revenue licence');
    this.date('insuranceExpiry', d.insuranceExpiry, 'insurance');
    this.date('emissionExpiry', d.emissionExpiry, 'emission test');
    return { branchId: d.branchId, reg, model, cls: d.cls, transmission: d.transmission, revenueExpiry: d.revenueExpiry, insuranceExpiry: d.insuranceExpiry, emissionExpiry: d.emissionExpiry };
  }

  /** Past dates are allowed (the vehicle just can't be booked until renewed); typos far in the future are not. */
  private date(field: string, date: LocalDate | null, label: string) {
    if (date == null) throw new InvalidParameterException(field, `Enter the ${label} expiry date.`);
    const today = this.zone.dateOf(this.clock.instant());
    if (date.isBefore(today.minusYears(5)) || date.isAfter(today.plusYears(10))) throw new InvalidParameterException(field, `Check the ${label} expiry date.`);
  }
}

function duplicate(reg: string) {
  return new ConflictException('duplicate-vehicle', `You already have a vehicle registered as ${reg}.`);
}

const VEHICLE_BODY = {
  branchId: F.uuid(),
  reg: F.string(),
  model: F.string(),
  cls: F.enumOf(VEHICLE_CLASSES),
  transmission: F.string(),
  revenueExpiry: F.localDate(),
  insuranceExpiry: F.localDate(),
  emissionExpiry: F.localDate(),
};

@Controller()
export class VehicleController {
  constructor(private readonly fleet: FleetService) {}

  /** Add a vehicle with its document expiry dates (school office) */
  @Post('schools/:schoolId/vehicles')
  @HttpCode(201)
  async create(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, VEHICLE_BODY);
    return this.fleet.create(currentUser(), schoolId, body);
  }

  /** Edit a vehicle's details and document expiry dates (school office) */
  @Put('schools/:schoolId/vehicles/:vehicleId')
  async edit(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const vehicleId = pathUuid(req, 'vehicleId');
    const body = readBody(req, VEHICLE_BODY);
    return this.fleet.update(currentUser(), schoolId, vehicleId, body);
  }

  /** Set a vehicle's status (active / maintenance, with the reason) */
  @Patch('schools/:schoolId/vehicles/:vehicleId')
  async update(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const vehicleId = pathUuid(req, 'vehicleId');
    const body = readBody(req, { status: F.string(), reason: F.string() });
    validate(body, { status: [V.notBlank()] });
    return this.fleet.setStatus(currentUser(), schoolId, vehicleId, body.status!, body.reason);
  }
}

/**
 * Vehicle revenue licence, insurance and emission certificate expiry: SMS to the school's owners at
 * 30, 14 and 3 days before, and once when it has expired (the vehicle can't be booked then).
 */
@Injectable()
export class VehicleDocumentAlerts implements ScheduledJob, OnModuleInit {
  static readonly STEPS = [30, 14, 3];

  constructor(
    private readonly fleet: Fleet,
    private readonly schools: SchoolDirectory,
    private readonly notifier: Notifier,
    private readonly scheduler: JobScheduler,
    private readonly zone: BusinessZone,
  ) {}

  onModuleInit() {
    this.scheduler.register(this, '0 30 7-20 * * *');
  }

  name(): string {
    return 'vehicle-document-alerts';
  }

  async run(now: Instant): Promise<number> {
    const today = this.zone.dateOf(now);
    let queued = 0;
    for (const school of await this.schools.activeSchools()) {
      const owners = await ownerPhones(this.schools, school.id);
      // No owner mobile: no SMS, but the alert still reaches the school's in-app notifications.
      for (const v of (await this.fleet.ofSchool(school.id)).filter((x) => x.status !== 'retired')) {
        const vehicle = `${v.reg} (${v.model})`;
        const steps = VehicleDocumentAlerts.STEPS;
        queued += await alert(this.notifier, owners, school, 'alert.vehicle-document', v.revenueExpiry!, today, `doc:${v.id}:revenue`, steps, (m) => m.param('vehicle', vehicle).param('document', new Phrase('document.revenue')));
        queued += await alert(this.notifier, owners, school, 'alert.vehicle-document', v.insuranceExpiry!, today, `doc:${v.id}:insurance`, steps, (m) => m.param('vehicle', vehicle).param('document', new Phrase('document.insurance')));
        if (v.emissionExpiry != null) {
          queued += await alert(this.notifier, owners, school, 'alert.vehicle-document', v.emissionExpiry, today, `doc:${v.id}:emission`, steps, (m) => m.param('vehicle', vehicle).param('document', new Phrase('document.emission')));
        }
      }
    }
    return queued;
  }
}

