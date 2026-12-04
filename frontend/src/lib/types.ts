/** Domain types — mirror SRS section 6.1 so the mock adapter can be swapped for a real API later. */

export type VehicleClass = "B" | "A" | "B1" | "C";
/** DMT licence categories, as on the back of the licence card (see lib/licence.ts). */
export type LicenceCategory = "A1" | "A" | "B1" | "B" | "C1" | "C" | "CE" | "D1" | "D" | "DE" | "G1" | "G" | "J";
export type Transmission = "manual" | "auto";
export type Stage = "medical" | "written" | "permit" | "training" | "trial" | "licensed";
export type Role = "visitor" | "student" | "owner" | "instructor" | "admin";
export type Locale = "en" | "si" | "ta";
export type EventType = "lesson" | "theory" | "written" | "trial" | "medical" | "simulator" | "deadline";
export type EventStatus = "scheduled" | "completed" | "no_show" | "cancelled";
export type PaymentMethod = "card" | "lankaqr" | "ezcash" | "cash" | "bank";
export type SkillKey =
  | "mirrors"
  | "movingOff"
  | "steering"
  | "reverseParking"
  | "lManoeuvre"
  | "roadRules"
  | "speed"
  | "junctions";

export interface Branch {
  id: string;
  schoolId: string;
  name: string;
  address: string;
  town: string;
  lat: number;
  lon: number;
  hours: string;
}

export interface School {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  about: string;
  town: string;
  district: string;
  dmtReg: string;
  verified: boolean;
  /** "rejected" exists in api mode only (an application the admin declined). */
  status: "active" | "pending" | "suspended" | "rejected";
  rating: number;
  reviewCount: number;
  passRate: number;
  yearsActive: number;
  languages: Locale[];
  classes: VehicleClass[];
  femaleInstructors: boolean;
  phone: string;
  monogram: string;
  hue: number;
  photos: string[];
  plan: "starter" | "growth" | "multi";
  appliedAt?: string;
}

export interface Instructor {
  id: string;
  schoolId: string;
  branchId: string;
  name: string;
  gender: "female" | "male";
  languages: Locale[];
  classes: VehicleClass[];
  licenceNo: string;
  licenceExpiry: string;
  rating: number;
  years: number;
  /** api mode, school office only: their mobile (they sign in to the instructor app with it). */
  phone?: string;
}

export interface Vehicle {
  id: string;
  schoolId: string;
  branchId: string;
  reg: string;
  model: string;
  cls: VehicleClass;
  transmission: Transmission;
  revenueExpiry: string;
  insuranceExpiry: string;
  emissionExpiry: string;
  /** "retired": taken out of the fleet for good (api mode); kept for its lesson history. */
  status: "active" | "maintenance" | "retired";
  /** Under maintenance: why, and since when (yyyy-mm-dd). */
  maintenanceReason?: string;
  maintenanceSince?: string;
}

export interface Package {
  id: string;
  schoolId: string;
  /** Main vehicle lessons are booked in (worked out from `categories`). */
  cls: VehicleClass;
  /** DMT categories the course prepares for; absent on packages from before categories (see categoriesOf). */
  categories?: LicenceCategory[];
  name: string;
  transmission: Transmission;
  lessons: number;
  theoryHours: number;
  durationWeeks: number;
  price: number;
  instalments: boolean;
  trialVehicle: boolean;
  popular?: boolean;
  /** api mode: false when the owner has hidden it from the public profile. */
  visible?: boolean;
}

/** Instructors page "Add instructor" / "Edit" form. */
export type InstructorInput = Omit<Instructor, "id" | "schoolId" | "rating" | "phone"> & { phone: string };

/** Settings page "Add branch" / "Edit": `location` is "lat, lon" as copied from Google Maps. */
export interface BranchInput {
  name: string;
  address: string;
  town: string;
  hours: string;
  location: string;
}

/** Calendar "New appointment": a theory class or one student's DMT written test, trial or NTMI medical. */
export interface AppointmentInput {
  type: "theory" | "written" | "trial" | "medical";
  start: string;
  minutes: number;
  enrolmentId?: string;
  instructorId?: string;
  vehicleId?: string;
  branchId?: string;
  capacity?: number;
  enrolmentIds?: string[];
  note?: string;
}

/** Vehicles page "Add vehicle" / "Edit" form. New vehicles start active. */
export type VehicleInput = Omit<Vehicle, "id" | "schoolId" | "status">;

/** Packages page "Add package" / "Edit" form. New packages are shown on the public profile. */
export type PackageInput = Omit<Package, "id" | "schoolId" | "visible" | "popular"> & { popular: boolean };

export interface Student {
  id: string;
  name: string;
  nic: string;
  dob: string;
  phone: string;
  email?: string;
  language: Locale;
  gender: "female" | "male";
  town: string;
  guardian?: { name: string; phone: string; relation: string };
}

export type Skills = Record<SkillKey, number>;

/** A DMT written test or trial sat (pass or fail), oldest first. */
export interface ExamAttempt {
  test: "written" | "trial";
  /** yyyy-mm-dd */
  on: string;
  passed: boolean;
  /** Trial: what the examiner faulted. */
  faults: SkillKey[];
  note?: string;
}

/** A failed test or trial: what went wrong (for the retraining plan). */
export interface FailDetails {
  faults: SkillKey[];
  note: string;
}

/** Stages a learner can register at (stage-wise registration). */
export type StartStage = Extract<Stage, "medical" | "written" | "training" | "trial">;

/** Heavy vehicle enrolment: the applicant's light licence, from the back of their card (yyyy-mm-dd). */
export interface PriorLicence {
  category: "B" | "B1" | "";
  date: string;
}

/** Enrolment forms "Where are you in the licence process?". Dates are yyyy-mm-dd ("" when not asked). */
export interface StartPoint {
  startStage: StartStage;
  medicalDate: string;
  permitDate: string;
}

export interface Enrolment {
  id: string;
  studentId: string;
  schoolId: string;
  packageId: string;
  instructorId: string;
  branchId: string;
  status: "pending" | "active" | "completed" | "cancelled";
  stage: Stage;
  /** The stage the student joined at; earlier stages were done before enrolling. Absent = "medical". */
  startStage?: StartStage;
  createdAt: string;
  medicalDate: string;
  writtenDate?: string;
  writtenResult?: "pass" | "fail";
  writtenAttempts: number;
  permitDate?: string;
  trialDate?: string;
  trialAttempts: number;
  licensedDate?: string;
  /** Written tests and trials sat, and new DMT applications after the attempt limit (api: from the stage history). */
  attempts?: ExamAttempt[];
  reapplied?: { test: "written" | "trial"; on: string }[];
  /** Heavy vehicle courses: the light licence the student held when enrolling. */
  priorCategory?: "B" | "B1";
  priorLicenceDate?: string;
  total: number;
  paid: number;
  lessonsTotal: number;
  skills: Skills;
  notes?: string;
}

export interface CalEvent {
  id: string;
  schoolId: string;
  type: EventType;
  title: string;
  start: string;
  end: string;
  status: EventStatus;
  studentId?: string;
  enrolmentId?: string;
  instructorId?: string;
  vehicleId?: string;
  branchId?: string;
  pickup?: string;
  capacity?: number;
  attendees?: string[];
  focus?: SkillKey[];
  note?: string;
}

export interface Payment {
  id: string;
  enrolmentId: string;
  schoolId: string;
  studentId: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  status: "paid" | "due" | "overdue" | "refunded";
  ref: string;
  label: string;
}

export interface Review {
  id: string;
  schoolId: string;
  author: string;
  town: string;
  rating: number;
  text: string;
  date: string;
  cls: VehicleClass;
  /** api mode, student app: the course this review is about. */
  enrolmentId?: string;
}

export interface Lead {
  id: string;
  name: string;
  school: string;
  phone: string;
  town: string;
  createdAt: string;
  /** api mode: the admin's follow-up. */
  status?: LeadStatus;
  note?: string;
}

export type LeadStatus = "new" | "contacted" | "converted" | "closed";

/** What a notification is about: its icon and the page it opens. */
export type NoticeKind = "general" | "exam" | "lesson" | "deadline" | "trial" | "payment" | "vehicle" | "instructor";

export interface Notice {
  id: string;
  audience: "student" | "school";
  ownerId: string;
  /** api mode: what it is about (older notices: "general"). */
  kind?: NoticeKind;
  tone: "info" | "warning" | "success" | "error";
  title: string;
  body: string;
  date: string;
  read: boolean;
}

export type ExpenseCategory = "rent" | "utilities" | "stationery" | "fuel" | "maintenance" | "insurance" | "salary" | "bank_charges" | "other";
export type ExpenseMethod = "cash" | "bank" | "card" | "cheque";

/** Money the school spent. Fuel and maintenance belong to a vehicle; maintenance says why. */
export interface Expense {
  id: string;
  category: ExpenseCategory;
  amount: number;
  /** yyyy-mm-dd, the day it was paid. */
  date: string;
  method: ExpenseMethod;
  vehicleId?: string;
  reason?: string;
  litres?: number;
  odometer?: number;
  /** Paid to (landlord, CEB, fuel station, garage, person). */
  vendor?: string;
  /** Receipt or invoice number. */
  reference?: string;
  note?: string;
  /** Part of a recorded salary month (changes only with the run). */
  salaryRunId?: string;
  payeeId?: string;
  /** Paid from this bank account (none: the main cash book). */
  accountId?: string;
  /** Paid by bank transfer to another bank: the fee is logged as its own expense. */
  interbank?: boolean;
  /** An inter-bank fee: the transaction or expense it came with (changes only with that). */
  transferId?: string;
  parentExpenseId?: string;
}
/** `fee`: the inter-bank fee's amount when `interbank` (the bank's charge; Rs 25 when not given). */
export type ExpenseInput = Omit<Expense, "id" | "salaryRunId" | "payeeId" | "transferId" | "parentExpenseId"> & { fee?: number };

/** The main cash book (one per school) or one of the school's bank accounts. */
export interface MoneyAccount {
  id: string;
  kind: "cash" | "bank";
  bank?: string;
  branch?: string;
  accountNo?: string;
  openingBalance: number;
  /** yyyy-mm-dd */
  openingDate?: string;
  active: boolean;
}
export type MoneyAccountInput = Pick<MoneyAccount, "bank" | "branch" | "accountNo" | "openingBalance" | "openingDate" | "active">;

/** Record transaction: deposit (into a bank), withdrawal (out of a bank) or other money from outside. */
export type TransferKind = "deposit" | "withdrawal" | "other";
export interface MoneyTransfer {
  id: string;
  kind: TransferKind;
  /** None for "other" (money from outside). */
  fromAccountId?: string;
  toAccountId: string;
  amount: number;
  date: string;
  note: string;
  /** Between two different banks: a separate fee from the sending bank. */
  interbank: boolean;
}
/** `fee`: the inter-bank fee's amount when `interbank` (the bank's charge; Rs 25 when not given). */
export type TransferInput = Omit<MoneyTransfer, "id"> & { fee?: number };

/**
 * How someone is paid: basic + per lesson, per lesson only (freelance instructor, no EPF/ETF), or a
 * fixed monthly salary. Instructors are linked so their lessons are counted from the calendar.
 */
export type PayType = "basic_lessons" | "lessons" | "monthly";
export interface Payee {
  id: string;
  instructorId?: string;
  name: string;
  role: string;
  payType: PayType;
  basic: number;
  lessonRate: number;
  epf: boolean;
  active: boolean;
}
export type PayeeInput = Omit<Payee, "id">;

export interface SalaryTotals {
  gross: number;
  employeeEpf: number;
  employerEpf: number;
  etf: number;
  net: number;
  cost: number;
}
/** One person's pay for a month. Lessons = completed; no-shows are paid too. */
export interface SalaryLine extends SalaryTotals {
  payeeId: string;
  instructorId?: string;
  name: string;
  role: string;
  payType: PayType;
  basic: number;
  lessonRate: number;
  lessons: number;
  noShows: number;
  lessonPay: number;
}
/** A month (yyyy-mm) recorded as paid. */
export interface SalaryRun extends SalaryTotals {
  id: string;
  month: string;
  paidOn: string;
  method: ExpenseMethod;
  /** Paid from this bank account (none: the main cash book). */
  accountId?: string;
  lines: SalaryLine[];
}
export interface SalarySheet {
  month: string;
  lines: SalaryLine[];
  totals: SalaryTotals;
  run?: SalaryRun;
}

export interface DemoData {
  schools: School[];
  branches: Branch[];
  instructors: Instructor[];
  vehicles: Vehicle[];
  packages: Package[];
  students: Student[];
  enrolments: Enrolment[];
  events: CalEvent[];
  payments: Payment[];
  reviews: Review[];
  leads: Lead[];
  notices: Notice[];
  /** api mode, school portal only: the school's booking rules, staff roster and upcoming leave. */
  settings?: SchoolSettings;
  staff?: StaffMember[];
  leave?: LeaveRequest[];
  /** School portal, owner and accountant only: what the school spends (front desk doesn't get these). */
  expenses?: Expense[];
  payees?: Payee[];
  salaryRuns?: SalaryRun[];
  accounts?: MoneyAccount[];
  transfers?: MoneyTransfer[];
  /** api mode, every portal: the licence rule library in effect today (replaces the LICENCE_RULES defaults). */
  licenceRules?: Partial<Record<LicenceRuleKey, number>>;
  /** api mode, admin only: subscription plans and platform figures. */
  plans?: PlanRow[];
  platform?: PlatformStats;
  /** api mode, student only: sharing per school, SMS reminders, pending account deletion. */
  privacy?: StudentPrivacy;
}

export type LicenceRuleKey =
  | "medicalValidMonths"
  | "permitValidMonths"
  | "minWaitAfterPermitMonths"
  | "minAgeTrial"
  | "minAgeWritten"
  | "writtenRetakeFee"
  | "maxWrittenAttempts"
  | "noviceMonthlyCap"
  | "minAgeHeavy"
  | "heavyPriorLicenceYears"
  | "writtenRetakeWaitDays"
  | "trialRetakeWaitDays"
  | "maxTrialAttempts"
  | "trialRetakeFee";

/** As on the admin Plans page: 0 = unlimited. */
export interface PlanRow {
  code: "starter" | "growth" | "multi";
  name: string;
  price: number;
  students: number;
  sms: number;
  branches: number;
}

export interface PlatformStats {
  /** % change in live schools since the 1st of the month; absent without a baseline. */
  liveDelta?: number;
  smsSentThisMonth: number;
  smsAllowance: number;
  growth: { label: string; value: number }[];
}

export interface StudentPrivacy {
  /** schoolId -> currently sharing details with that school */
  sharing: Record<string, boolean>;
  smsReminders: boolean;
  deletionDue?: string;
}

export interface SchoolSettings {
  cancelCutoffHours: number;
  depositPercent: number;
  bookingBalanceLimit: number;
  lessonMinutes: number;
  maxInstalments: number;
}

export interface StaffMember {
  id: string;
  name: string;
  role: "owner" | "front_desk" | "accountant" | "instructor";
  phone?: string;
  hasAccount: boolean;
}

export interface LeaveRequest {
  id: string;
  instructorId: string;
  date: string;
  status: "requested" | "approved" | "rejected" | "withdrawn";
  reason?: string;
}

export interface Session {
  role: Role;
  studentId: string;
  schoolId: string;
  instructorId: string;
}

/* ------------------------- Public marketplace -------------------------- */
/** Field names match the API's public endpoints (drivehub-api, /api/v1/public/*). */

/** A listed school plus what cards, search and the map need, precomputed. */
export interface SchoolSummary extends School {
  /** Cheapest visible package: overall ("all") and per class. */
  fromPrice: Partial<Record<VehicleClass | "all", number>>;
  /** First branch location, for map pins. */
  pin?: { lat: number; lon: number };
  /** Towns a search should match: home town, branch towns and nearby towns. */
  serviceTowns: string[];
}

/** What the marketplace shows about an instructor (no licence details). */
export type PublicInstructor = Pick<Instructor, "id" | "schoolId" | "branchId" | "name" | "gender" | "languages" | "classes" | "rating" | "years">;

export interface SchoolProfileData {
  school: SchoolSummary;
  branches: Branch[];
  instructors: PublicInstructor[];
  packages: Package[];
}

export interface FeaturedReview extends Review {
  schoolName: string;
}

export interface ClassStats {
  packages: number;
  manualFrom?: number | null;
  autoFrom?: number | null;
  avgWeeks: number;
  avgLessons: number;
}

export interface PublicStats {
  activeSchools: number;
  avgPassRate: number;
  carFrom?: number | null;
  classes: Record<VehicleClass, ClassStats>;
}
