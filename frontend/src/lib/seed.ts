/**
 * Demo seed data. Static catalogue (schools, instructors, packages…) is fixed;
 * everything with a date is generated relative to `today`, so the demo never
 * looks out of date. Generation is deterministic for a given day.
 */
import type {
  Branch, CalEvent, DemoData, Enrolment, Instructor, Package, Payment, PaymentMethod,
  Review, School, Skills, Stage, Student, Vehicle, VehicleClass,
} from "./types";
import { addDays, addMonths, atTime, isoDay, overlaps, startOfDay } from "./dates";
import { SKILL_KEYS } from "./rules";
import { seedExpenses } from "./seedExpenses";

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------ Schools ------------------------------ */
export const SCHOOLS: School[] = [
  {
    id: "sch-01", slug: "lanka-drive-academy", name: "Lanka Drive Academy", tagline: "Calm instructors, real Colombo roads.",
    about: "Family-run since 2012. We teach on the roads you will actually drive — High Level Road at rush hour included — with dual-control cars and patient instructors who speak Sinhala, Tamil and English.",
    town: "Nugegoda", district: "Colombo", dmtReg: "DMT/WP/DS/0412", verified: true, status: "active", rating: 4.8, reviewCount: 214,
    passRate: 86, yearsActive: 14, languages: ["si", "en", "ta"], classes: ["B", "A", "B1"], femaleInstructors: true,
    phone: "011 285 4412", monogram: "LD", hue: 45, photos: ["womanAtWheel", "whiteSedan", "cone"], plan: "growth",
  },
  {
    id: "sch-02", slug: "green-lane-driving-school", name: "Green Lane Driving School", tagline: "Motorcycle specialists with weekend batches.",
    about: "Best known for two-wheeler training, with a closed practice yard for the figure-eight and slow-ride tests. Weekend batches for working students.",
    town: "Maharagama", district: "Colombo", dmtReg: "DMT/WP/DS/0287", verified: true, status: "active", rating: 4.6, reviewCount: 158,
    passRate: 81, yearsActive: 9, languages: ["si", "en"], classes: ["A", "B"], femaleInstructors: true,
    phone: "011 284 9031", monogram: "GL", hue: 140, photos: ["motorcycle", "manDriving"], plan: "starter",
  },
  {
    id: "sch-03", slug: "kelani-motor-training", name: "Kelani Motor Training", tagline: "From three-wheelers to heavy vehicles.",
    about: "Two branches on the Kandy Road corridor. The only school in the area with a heavy-vehicle yard and a theory room with a driving simulator.",
    town: "Kelaniya", district: "Gampaha", dmtReg: "DMT/WP/DS/0533", verified: true, status: "active", rating: 4.5, reviewCount: 131,
    passRate: 79, yearsActive: 18, languages: ["si", "en"], classes: ["B", "A", "B1", "C"], femaleInstructors: false,
    phone: "011 291 7745", monogram: "KM", hue: 210, photos: ["bus", "tukStreet"], plan: "multi",
  },
  {
    id: "sch-04", slug: "hill-country-drivers", name: "Hill Country Drivers", tagline: "Hill starts, hairpins and confidence.",
    about: "If you can drive Kandy's hills, you can drive anywhere. Small groups, late-evening slots and lessons in Sinhala, Tamil or English.",
    town: "Kandy", district: "Kandy", dmtReg: "DMT/CP/DS/0118", verified: true, status: "active", rating: 4.7, reviewCount: 97,
    passRate: 83, yearsActive: 11, languages: ["si", "ta", "en"], classes: ["B", "A"], femaleInstructors: true,
    phone: "081 222 6610", monogram: "HC", hue: 95, photos: ["mountainRoad", "driverToyota"], plan: "growth",
  },
  {
    id: "sch-05", slug: "wayamba-learner-centre", name: "Wayamba Learner Centre", tagline: "Friendly, affordable, flexible.",
    about: "Affordable packages with instalments and evening lessons after work. Three-wheeler and motorcycle bundles popular with first-time riders.",
    town: "Kurunegala", district: "Kurunegala", dmtReg: "DMT/NW/DS/0094", verified: true, status: "active", rating: 4.4, reviewCount: 76,
    passRate: 77, yearsActive: 7, languages: ["si", "en"], classes: ["B", "B1", "A"], femaleInstructors: false,
    phone: "037 223 4410", monogram: "WL", hue: 25, photos: ["tukLighthouse", "coupleInCar"], plan: "starter",
  },
  {
    id: "sch-06", slug: "lagoon-side-driving-school", name: "Lagoon Side Driving School", tagline: "Automatic cars, airport-road practice.",
    about: "Mostly automatic cars, which suits returning workers and first-time drivers. Practice routes include the airport expressway approach.",
    town: "Negombo", district: "Gampaha", dmtReg: "DMT/WP/DS/0451", verified: true, status: "active", rating: 4.6, reviewCount: 88,
    passRate: 80, yearsActive: 8, languages: ["si", "ta", "en"], classes: ["B", "A"], femaleInstructors: true,
    phone: "031 223 9081", monogram: "LS", hue: 190, photos: ["driverToyota", "colombo"], plan: "growth",
  },
  {
    id: "sch-07", slug: "southern-star-drive-school", name: "Southern Star Drive School", tagline: "Galle's patient instructors.",
    about: "Small school, big results. Lessons start from the Fort and finish on the Matara Road, with Tamil- and Sinhala-speaking instructors.",
    town: "Galle", district: "Galle", dmtReg: "DMT/SP/DS/0207", verified: true, status: "active", rating: 4.5, reviewCount: 64,
    passRate: 78, yearsActive: 6, languages: ["si", "ta"], classes: ["B", "A", "B1"], femaleInstructors: false,
    phone: "091 223 5512", monogram: "SS", hue: 330, photos: ["tukLighthouse", "carKey"], plan: "starter",
  },
  {
    id: "sch-08", slug: "pearl-city-heavy-vehicles", name: "Pearl City Heavy Vehicle School", tagline: "Lorry and bus training on a closed yard.",
    about: "New on the platform. Specialises in heavy-vehicle licences for drivers changing careers.",
    town: "Peliyagoda", district: "Gampaha", dmtReg: "DMT/WP/DS/0688", verified: false, status: "pending", rating: 0, reviewCount: 0,
    passRate: 0, yearsActive: 3, languages: ["si", "en"], classes: ["C", "B"], femaleInstructors: false,
    phone: "011 294 1180", monogram: "PC", hue: 260, photos: ["bus"], plan: "starter", appliedAt: "",
  },
];

export const BRANCHES: Branch[] = [
  { id: "br-01", schoolId: "sch-01", name: "Nugegoda (main)", address: "214 High Level Road, Nugegoda", town: "Nugegoda", lat: 6.872, lon: 79.889, hours: "Mon–Sat 6.30 am – 7 pm" },
  { id: "br-02", schoolId: "sch-01", name: "Kottawa", address: "38 Pannipitiya Road, Kottawa", town: "Kottawa", lat: 6.841, lon: 79.965, hours: "Mon–Sat 7 am – 6 pm" },
  { id: "br-03", schoolId: "sch-02", name: "Maharagama", address: "77 Old Road, Maharagama", town: "Maharagama", lat: 6.848, lon: 79.926, hours: "Daily 6 am – 6 pm" },
  { id: "br-04", schoolId: "sch-03", name: "Kelaniya", address: "502 Kandy Road, Kelaniya", town: "Kelaniya", lat: 6.956, lon: 79.922, hours: "Mon–Sat 7 am – 6 pm" },
  { id: "br-05", schoolId: "sch-03", name: "Kadawatha", address: "19 Ganemulla Road, Kadawatha", town: "Kadawatha", lat: 7.001, lon: 79.953, hours: "Mon–Sat 7 am – 6 pm" },
  { id: "br-06", schoolId: "sch-04", name: "Kandy town", address: "41 Peradeniya Road, Kandy", town: "Kandy", lat: 7.29, lon: 80.633, hours: "Mon–Sat 6.30 am – 8 pm" },
  { id: "br-07", schoolId: "sch-05", name: "Kurunegala", address: "12 Puttalam Road, Kurunegala", town: "Kurunegala", lat: 7.487, lon: 80.365, hours: "Mon–Sat 7 am – 7 pm" },
  { id: "br-08", schoolId: "sch-06", name: "Negombo", address: "88 Lewis Place, Negombo", town: "Negombo", lat: 7.209, lon: 79.838, hours: "Daily 7 am – 6 pm" },
  { id: "br-09", schoolId: "sch-07", name: "Galle", address: "6 Wakwella Road, Galle", town: "Galle", lat: 6.054, lon: 80.221, hours: "Mon–Sat 7 am – 6 pm" },
  { id: "br-10", schoolId: "sch-08", name: "Peliyagoda", address: "3 Nuge Road, Peliyagoda", town: "Peliyagoda", lat: 6.968, lon: 79.884, hours: "Mon–Fri 8 am – 5 pm" },
];

export const INSTRUCTORS: Instructor[] = [
  { id: "ins-01", schoolId: "sch-01", branchId: "br-01", name: "Sunil Wickramaratne", gender: "male", languages: ["si", "en"], classes: ["B", "B1"], licenceNo: "DI-WP-1182", licenceExpiry: "2028-04-30", rating: 4.8, years: 16 },
  { id: "ins-02", schoolId: "sch-01", branchId: "br-01", name: "Chandani Perera", gender: "female", languages: ["si", "en"], classes: ["B"], licenceNo: "DI-WP-2041", licenceExpiry: "2027-09-15", rating: 4.9, years: 9 },
  { id: "ins-03", schoolId: "sch-01", branchId: "br-02", name: "Ayesha Fernando", gender: "female", languages: ["si", "en", "ta"], classes: ["B", "A"], licenceNo: "DI-WP-2290", licenceExpiry: "2027-01-10", rating: 4.7, years: 6 },
  { id: "ins-04", schoolId: "sch-01", branchId: "br-01", name: "Mohamed Imran", gender: "male", languages: ["ta", "si", "en"], classes: ["A", "B", "B1"], licenceNo: "DI-WP-1765", licenceExpiry: "2028-11-02", rating: 4.8, years: 12 },
  { id: "ins-05", schoolId: "sch-02", branchId: "br-03", name: "Nadeesha Gunasekara", gender: "female", languages: ["si", "en"], classes: ["A", "B"], licenceNo: "DI-WP-2310", licenceExpiry: "2027-06-20", rating: 4.6, years: 5 },
  { id: "ins-06", schoolId: "sch-02", branchId: "br-03", name: "Ruwan Ekanayake", gender: "male", languages: ["si"], classes: ["A"], licenceNo: "DI-WP-1544", licenceExpiry: "2028-02-14", rating: 4.5, years: 10 },
  { id: "ins-07", schoolId: "sch-03", branchId: "br-04", name: "Lalith Senanayake", gender: "male", languages: ["si", "en"], classes: ["C", "B"], licenceNo: "DI-WP-0981", licenceExpiry: "2027-12-01", rating: 4.5, years: 21 },
  { id: "ins-08", schoolId: "sch-03", branchId: "br-05", name: "Pradeep Kumara", gender: "male", languages: ["si"], classes: ["B1", "A", "B"], licenceNo: "DI-WP-1630", licenceExpiry: "2028-07-08", rating: 4.4, years: 8 },
  { id: "ins-09", schoolId: "sch-04", branchId: "br-06", name: "Shalini Kumaran", gender: "female", languages: ["ta", "en", "si"], classes: ["B"], licenceNo: "DI-CP-0412", licenceExpiry: "2027-10-30", rating: 4.8, years: 7 },
  { id: "ins-10", schoolId: "sch-05", branchId: "br-07", name: "Asanka Herath", gender: "male", languages: ["si"], classes: ["B", "B1", "A"], licenceNo: "DI-NW-0233", licenceExpiry: "2028-03-22", rating: 4.4, years: 9 },
  { id: "ins-11", schoolId: "sch-06", branchId: "br-08", name: "Melani Jayawardena", gender: "female", languages: ["si", "en"], classes: ["B"], licenceNo: "DI-WP-2402", licenceExpiry: "2028-05-05", rating: 4.7, years: 4 },
  { id: "ins-12", schoolId: "sch-07", branchId: "br-09", name: "Rizwan Hameed", gender: "male", languages: ["ta", "si"], classes: ["B", "A", "B1"], licenceNo: "DI-SP-0315", licenceExpiry: "2027-08-18", rating: 4.5, years: 11 },
];

export const VEHICLES: Vehicle[] = [
  { id: "veh-01", schoolId: "sch-01", branchId: "br-01", reg: "WP CAB-4521", model: "Suzuki Alto 800", cls: "B", transmission: "manual", revenueExpiry: "2027-03-31", insuranceExpiry: "2027-02-14", emissionExpiry: "2027-03-01", status: "active" },
  { id: "veh-02", schoolId: "sch-01", branchId: "br-01", reg: "WP CBK-7720", model: "Toyota Vitz", cls: "B", transmission: "auto", revenueExpiry: "2027-06-30", insuranceExpiry: "2027-05-20", emissionExpiry: "2027-06-01", status: "active" },
  { id: "veh-03", schoolId: "sch-01", branchId: "br-02", reg: "WP CAX-1094", model: "Suzuki Wagon R", cls: "B", transmission: "auto", revenueExpiry: "2026-12-31", insuranceExpiry: "2026-12-05", emissionExpiry: "2026-12-20", status: "active" },
  { id: "veh-04", schoolId: "sch-01", branchId: "br-01", reg: "WP QA-3310", model: "Bajaj RE three-wheeler", cls: "B1", transmission: "manual", revenueExpiry: "2027-04-30", insuranceExpiry: "2027-04-02", emissionExpiry: "2027-04-15", status: "active" },
  { id: "veh-05", schoolId: "sch-01", branchId: "br-01", reg: "WP BFG-2210", model: "Honda CD 125", cls: "A", transmission: "manual", revenueExpiry: "2027-08-31", insuranceExpiry: "2027-08-10", emissionExpiry: "2027-08-01", status: "active" },
  { id: "veh-06", schoolId: "sch-01", branchId: "br-02", reg: "WP CAD-6608", model: "Suzuki Alto K10", cls: "B", transmission: "manual", revenueExpiry: "2027-01-31", insuranceExpiry: "2027-01-12", emissionExpiry: "2027-01-20", status: "maintenance" },
  { id: "veh-07", schoolId: "sch-02", branchId: "br-03", reg: "WP BJK-4471", model: "Honda Dio", cls: "A", transmission: "auto", revenueExpiry: "2027-05-31", insuranceExpiry: "2027-05-01", emissionExpiry: "2027-05-10", status: "active" },
  { id: "veh-08", schoolId: "sch-02", branchId: "br-03", reg: "WP BHT-2082", model: "Bajaj Discover 125", cls: "A", transmission: "manual", revenueExpiry: "2027-09-30", insuranceExpiry: "2027-09-02", emissionExpiry: "2027-09-15", status: "active" },
  { id: "veh-09", schoolId: "sch-02", branchId: "br-03", reg: "WP CAH-3307", model: "Toyota Aqua", cls: "B", transmission: "auto", revenueExpiry: "2027-07-31", insuranceExpiry: "2027-07-01", emissionExpiry: "2027-07-10", status: "active" },
  { id: "veh-10", schoolId: "sch-03", branchId: "br-04", reg: "WP LH-8821", model: "Isuzu ELF lorry", cls: "C", transmission: "manual", revenueExpiry: "2027-02-28", insuranceExpiry: "2027-02-01", emissionExpiry: "2027-02-15", status: "active" },
];

const PKG = (schoolId: string, n: number, cls: VehicleClass, name: string, transmission: "manual" | "auto", lessons: number, theoryHours: number, weeks: number, price: number, popular = false): Package => ({
  id: `pkg-${schoolId.slice(4)}-${n}`, schoolId, cls, name, transmission, lessons, theoryHours, durationWeeks: weeks, price, instalments: price > 20000, trialVehicle: true, popular,
});

export const PACKAGES: Package[] = [
  PKG("sch-01", 1, "B", "Car — manual", "manual", 15, 8, 12, 38500),
  PKG("sch-01", 2, "B", "Car — automatic", "auto", 20, 8, 12, 44000, true),
  PKG("sch-01", 3, "A", "Motorcycle", "manual", 8, 4, 6, 18500),
  PKG("sch-01", 4, "B1", "Three-wheeler", "manual", 10, 4, 8, 24000),
  PKG("sch-02", 1, "A", "Motorcycle — weekend", "manual", 9, 4, 6, 17500, true),
  PKG("sch-02", 2, "A", "Scooter (auto)", "auto", 7, 4, 4, 15500),
  PKG("sch-02", 3, "B", "Car — automatic", "auto", 18, 8, 12, 41500),
  PKG("sch-03", 1, "B", "Car — manual", "manual", 15, 8, 12, 36000),
  PKG("sch-03", 2, "B1", "Three-wheeler", "manual", 10, 4, 8, 22500, true),
  PKG("sch-03", 3, "C", "Heavy vehicle (lorry)", "manual", 20, 10, 16, 68000),
  PKG("sch-03", 4, "A", "Motorcycle", "manual", 8, 4, 6, 17000),
  PKG("sch-04", 1, "B", "Car — manual (hill)", "manual", 18, 8, 12, 42000, true),
  PKG("sch-04", 2, "A", "Motorcycle", "manual", 8, 4, 6, 19000),
  PKG("sch-05", 1, "B", "Car — manual", "manual", 15, 8, 12, 34500),
  PKG("sch-05", 2, "B1", "Three-wheeler", "manual", 10, 4, 8, 21000, true),
  PKG("sch-05", 3, "A", "Motorcycle", "manual", 8, 4, 6, 16000),
  PKG("sch-06", 1, "B", "Car — automatic", "auto", 20, 8, 12, 45500, true),
  PKG("sch-06", 2, "A", "Scooter (auto)", "auto", 7, 4, 4, 16500),
  PKG("sch-07", 1, "B", "Car — manual", "manual", 15, 8, 12, 35500),
  PKG("sch-07", 2, "B1", "Three-wheeler", "manual", 10, 4, 8, 22000, true),
  PKG("sch-07", 3, "A", "Motorcycle", "manual", 8, 4, 6, 17000),
  PKG("sch-08", 1, "C", "Heavy vehicle (lorry)", "manual", 22, 10, 16, 72000),
];

/* ------------------------------ Students ----------------------------- */
const NAMES: [string, "female" | "male", "si" | "ta" | "en", string][] = [
  ["Dilini Fernando", "female", "si", "Nugegoda"],
  ["Kasun Jayasinghe", "male", "si", "Kohuwala"],
  ["Tharushi Silva", "female", "si", "Delkanda"],
  ["Mohamed Rizwan", "male", "ta", "Wellawatte"],
  ["Kavya Sivakumar", "female", "ta", "Dehiwala"],
  ["Ravindu Bandara", "male", "si", "Maharagama"],
  ["Sachini Rathnayake", "female", "si", "Pannipitiya"],
  ["Arun Selvaraj", "male", "ta", "Kotahena"],
  ["Chamodi Herath", "female", "si", "Kottawa"],
  ["Pasindu Gunawardena", "male", "si", "Boralesgamuwa"],
  ["Hiruni Senanayake", "female", "en", "Rajagiriya"],
  ["Dulaj Madushanka", "male", "si", "Homagama"],
  ["Nethmi Karunaratne", "female", "si", "Nugegoda"],
  ["Yasiru Dissanayake", "male", "si", "Mirihana"],
  ["Fathima Nuha", "female", "ta", "Dematagoda"],
  ["Shehan De Mel", "male", "en", "Battaramulla"],
  ["Imesha Wijeratne", "female", "si", "Kirulapone"],
  ["Lahiru Abeysekara", "male", "si", "Piliyandala"],
  ["Priya Natarajan", "female", "ta", "Bambalapitiya"],
  ["Chathura Mendis", "male", "si", "Moratuwa"],
  ["Ishara Wickramasinghe", "female", "si", "Talawatugoda"],
  ["Nuwan Pathirana", "male", "si", "Kesbewa"],
  ["Ayodhya Samarasinghe", "female", "si", "Gangodawila"],
  ["Sajith Kumarasiri", "male", "si", "Kottawa"],
  ["Madhavi Ranasinghe", "female", "en", "Nawala"],
  ["Thilina Weerasinghe", "male", "si", "Udahamulla"],
  ["Ramesh Krishnan", "male", "ta", "Wattala"],
  ["Sanduni Peiris", "female", "si", "Kadawatha"],
  ["Vishwa Rajapakse", "male", "si", "Kurunegala"],
  ["Anjali Mahendran", "female", "ta", "Kandy"],
  ["Kevin Fonseka", "male", "en", "Negombo"],
  ["Gayani Liyanage", "female", "si", "Galle"],
  ["Malith Jayalath", "male", "si", "Kelaniya"],
  ["Oshadi Kodithuwakku", "female", "si", "Ja-Ela"],
  ["Hasitha Premaratne", "male", "si", "Kandy"],
  ["Nimesha Abeyratne", "female", "si", "Maharagama"],
  ["Dinuka Alwis", "male", "si", "Nugegoda"],
  ["Sharmila Ganeshan", "female", "ta", "Wellawatte"],
  ["Roshan Aththanayake", "male", "si", "Kottawa"],
  ["Vihanga Gamage", "female", "si", "Pannipitiya"],
];

function pick<T>(r: () => number, arr: T[]): T {
  return arr[Math.floor(r() * arr.length)];
}

function makeSkills(r: () => number, level: number): Skills {
  const s = {} as Skills;
  for (const k of SKILL_KEYS) s[k] = Math.max(0, Math.min(5, Math.round(level + (r() - 0.5) * 2)));
  return s;
}

/** Stage distribution for the 40 students (index-aligned). */
const PLAN: { school: string; pkg: number; stage: Stage; weeksIn: number }[] = [
  { school: "sch-01", pkg: 2, stage: "training", weeksIn: 13 }, // Dilini — demo student
  { school: "sch-01", pkg: 1, stage: "training", weeksIn: 9 },
  { school: "sch-01", pkg: 2, stage: "trial", weeksIn: 16 },
  { school: "sch-01", pkg: 3, stage: "training", weeksIn: 6 },
  { school: "sch-01", pkg: 2, stage: "training", weeksIn: 11 },
  { school: "sch-01", pkg: 1, stage: "written", weeksIn: 2 },
  { school: "sch-01", pkg: 4, stage: "training", weeksIn: 7 },
  { school: "sch-01", pkg: 1, stage: "permit", weeksIn: 4 },
  { school: "sch-01", pkg: 2, stage: "medical", weeksIn: 0 },
  { school: "sch-01", pkg: 1, stage: "training", weeksIn: 12 },
  { school: "sch-01", pkg: 2, stage: "licensed", weeksIn: 22 },
  { school: "sch-01", pkg: 3, stage: "trial", weeksIn: 15 },
  { school: "sch-01", pkg: 2, stage: "training", weeksIn: 10 },
  { school: "sch-01", pkg: 1, stage: "written", weeksIn: 1 },
  { school: "sch-01", pkg: 4, stage: "training", weeksIn: 8 },
  { school: "sch-01", pkg: 2, stage: "training", weeksIn: 14 },
  { school: "sch-01", pkg: 1, stage: "permit", weeksIn: 5 },
  { school: "sch-01", pkg: 2, stage: "licensed", weeksIn: 20 },
  { school: "sch-01", pkg: 1, stage: "training", weeksIn: 13 },
  { school: "sch-01", pkg: 3, stage: "medical", weeksIn: 0 },
  { school: "sch-01", pkg: 2, stage: "training", weeksIn: 9 },
  { school: "sch-01", pkg: 1, stage: "trial", weeksIn: 17 },
  { school: "sch-01", pkg: 2, stage: "written", weeksIn: 2 },
  { school: "sch-01", pkg: 1, stage: "training", weeksIn: 11 },
  { school: "sch-01", pkg: 2, stage: "medical", weeksIn: 0 },
  { school: "sch-01", pkg: 4, stage: "permit", weeksIn: 4 },
  { school: "sch-02", pkg: 1, stage: "training", weeksIn: 5 },
  { school: "sch-03", pkg: 2, stage: "training", weeksIn: 6 },
  { school: "sch-05", pkg: 2, stage: "permit", weeksIn: 4 },
  { school: "sch-04", pkg: 1, stage: "training", weeksIn: 10 },
  { school: "sch-06", pkg: 1, stage: "trial", weeksIn: 15 },
  { school: "sch-07", pkg: 1, stage: "training", weeksIn: 8 },
  { school: "sch-03", pkg: 1, stage: "written", weeksIn: 2 },
  { school: "sch-03", pkg: 3, stage: "training", weeksIn: 9 },
  { school: "sch-04", pkg: 2, stage: "licensed", weeksIn: 18 },
  { school: "sch-02", pkg: 3, stage: "training", weeksIn: 7 },
  { school: "sch-01", pkg: 2, stage: "training", weeksIn: 6 },
  { school: "sch-06", pkg: 1, stage: "training", weeksIn: 9 },
  { school: "sch-01", pkg: 1, stage: "training", weeksIn: 8 },
  { school: "sch-02", pkg: 1, stage: "permit", weeksIn: 3 },
];

/* ----------------------------- Generator ----------------------------- */
export function buildSeed(today = new Date()): DemoData {
  const r = prng(20261116);
  const t0 = startOfDay(today);

  const students: Student[] = NAMES.map(([name, gender, language, town], i) => {
    const young = i === 8 || i === 19; // two 17-year-olds with a guardian
    const age = young ? 17 : 18 + Math.floor(r() * 22);
    const dob = addDays(addMonths(t0, -12 * age), -Math.floor(r() * 300));
    const num = String(200000000 + Math.floor(r() * 99999999)).slice(0, 9);
    return {
      id: `stu-${String(i + 1).padStart(2, "0")}`,
      name, gender, language, town,
      nic: `${dob.getFullYear()}${num.slice(0, 3)}••••${num.slice(-1)}`,
      dob: isoDay(dob),
      phone: `07${pick(r, ["0", "1", "2", "5", "6", "7", "8"])} ${String(100 + Math.floor(r() * 899))} ${String(1000 + Math.floor(r() * 8999))}`,
      email: i === 0 ? "dilini.f@example.lk" : undefined,
      guardian: young ? { name: i === 8 ? "Saman Herath" : "Kumari Jayasinghe", phone: "077 412 9930", relation: i === 8 ? "Father" : "Mother" } : undefined,
    };
  });

  const instructorsBySchool = (sid: string) => INSTRUCTORS.filter((x) => x.schoolId === sid);

  const enrolments: Enrolment[] = PLAN.map((p, i) => {
    const pkg = PACKAGES.find((k) => k.id === `pkg-${p.school.slice(4)}-${p.pkg}`)!;
    const created = addDays(t0, -(p.weeksIn * 7 + Math.floor(r() * 5)));
    const insts = instructorsBySchool(p.school).filter((x) => x.classes.includes(pkg.cls));
    const instructor = i === 0 ? INSTRUCTORS[1] : pick(r, insts.length ? insts : instructorsBySchool(p.school));
    const branch = BRANCHES.find((b) => b.id === instructor.branchId)!;
    const medical = addDays(created, -3);
    const order = ["medical", "written", "permit", "training", "trial", "licensed"];
    const si = order.indexOf(p.stage);
    const written = si >= 2 ? addDays(created, 10 + Math.floor(r() * 6)) : undefined;
    const permit = written ? addDays(written, 0) : undefined;
    const level = p.stage === "training" ? 1.5 + (p.weeksIn / 14) * 2.6 : p.stage === "trial" || p.stage === "licensed" ? 4.5 : 0.5;
    const skills = makeSkills(r, si >= 3 ? level : 0);
    if (i === 0) Object.assign(skills, { mirrors: 5, movingOff: 4, steering: 4, reverseParking: 3, lManoeuvre: 3, roadRules: 4, speed: 4, junctions: 3 });
    const paidShare = p.stage === "licensed" ? 1 : p.stage === "medical" ? 0.3 : Math.min(1, 0.3 + p.weeksIn / 20 + (r() < 0.25 ? -0.2 : 0));
    const paid = Math.round((pkg.price * paidShare) / 500) * 500;
    return {
      id: `enr-${String(i + 1).padStart(2, "0")}`,
      studentId: students[i].id,
      schoolId: p.school,
      packageId: pkg.id,
      instructorId: instructor.id,
      branchId: branch.id,
      status: p.stage === "licensed" ? "completed" : "active",
      stage: p.stage,
      createdAt: created.toISOString(),
      medicalDate: isoDay(medical),
      writtenDate: written ? isoDay(written) : undefined,
      writtenResult: written ? "pass" : undefined,
      writtenAttempts: written ? (r() < 0.2 ? 2 : 1) : 0,
      permitDate: permit ? isoDay(permit) : undefined,
      trialDate: p.stage === "licensed" ? isoDay(addDays(t0, -14 - Math.floor(r() * 20))) : undefined,
      trialAttempts: p.stage === "licensed" ? 1 : 0,
      licensedDate: p.stage === "licensed" ? isoDay(addDays(t0, -10)) : undefined,
      total: pkg.price,
      paid: Math.min(pkg.price, Math.max(5000, paid)),
      lessonsTotal: pkg.lessons,
      skills,
    };
  });

  // Demo student Dilini also learns motorcycle at Green Lane (multi-school story)
  enrolments.push({
    id: "enr-41", studentId: "stu-01", schoolId: "sch-02", packageId: "pkg-02-1", instructorId: "ins-05", branchId: "br-03",
    status: "active", stage: "training", createdAt: addDays(t0, -38).toISOString(), medicalDate: isoDay(addDays(t0, -60)),
    writtenDate: isoDay(addDays(t0, -92)), writtenResult: "pass", writtenAttempts: 1, permitDate: isoDay(addDays(t0, -92)),
    trialAttempts: 0, total: 17500, paid: 10000, lessonsTotal: 9,
    skills: { mirrors: 4, movingOff: 3, steering: 3, reverseParking: 2, lManoeuvre: 2, roadRules: 4, speed: 3, junctions: 3 },
  });
  // Dilini's dates: permit ~10 weeks ago so the earliest trial is about two weeks away
  enrolments[0].writtenDate = isoDay(addDays(t0, -76));
  enrolments[0].permitDate = isoDay(addDays(t0, -76));
  enrolments[0].medicalDate = isoDay(addDays(t0, -98));
  enrolments[0].createdAt = addDays(t0, -95).toISOString();

  /* ------------------------------ Events ------------------------------ */
  const events: CalEvent[] = [];
  let evN = 0;
  const id = () => `evt-${String(++evN).padStart(4, "0")}`;
  const hours = [6.5, 8, 9.5, 11, 14, 15.5, 17];

  const tryPlace = (e: Enrolment, day: Date, status: CalEvent["status"]) => {
    const pkg = PACKAGES.find((k) => k.id === e.packageId)!;
    const vehs = VEHICLES.filter((v) => v.schoolId === e.schoolId && v.cls === pkg.cls && v.status === "active");
    const veh = vehs.find((v) => v.transmission === pkg.transmission) ?? vehs[0];
    for (let attempt = 0; attempt < hours.length; attempt++) {
      const h = hours[(Math.floor(r() * hours.length) + attempt) % hours.length];
      const start = atTime(day, Math.floor(h), (h % 1) * 60).toISOString();
      const end = new Date(new Date(start).getTime() + 60 * 60_000).toISOString();
      const clash = events.some((ev) => overlaps(start, end, ev.start, ev.end) && (ev.instructorId === e.instructorId || (veh && ev.vehicleId === veh.id) || ev.studentId === e.studentId));
      if (clash) continue;
      const branch = BRANCHES.find((b) => b.id === e.branchId)!;
      const st = students.find((s) => s.id === e.studentId)!;
      events.push({
        id: id(), schoolId: e.schoolId, type: "lesson", title: `${pkg.cls === "A" ? "Motorcycle" : pkg.cls === "B1" ? "Three-wheeler" : pkg.cls === "C" ? "Heavy vehicle" : "Car"} lesson`,
        start, end, status, studentId: e.studentId, enrolmentId: e.id, instructorId: e.instructorId, vehicleId: veh?.id, branchId: branch.id,
        pickup: r() < 0.5 ? `${st.town} junction` : branch.name,
        focus: [pick(r, SKILL_KEYS), pick(r, SKILL_KEYS)].filter((v, i2, a) => a.indexOf(v) === i2),
      });
      return;
    }
  };

  // Theory classes (Tue & Thu, 5 pm) for each school with active students
  for (const s of SCHOOLS.filter((x) => x.status === "active")) {
    for (let d = -14; d <= 14; d++) {
      const day = addDays(t0, d);
      if (day.getDay() !== 2 && day.getDay() !== 4) continue;
      const br = BRANCHES.find((b) => b.schoolId === s.id)!;
      events.push({
        id: id(), schoolId: s.id, type: "theory", title: "Theory class — road signs and rules", start: atTime(day, 17).toISOString(),
        end: atTime(day, 18, 30).toISOString(), status: d < 0 ? "completed" : "scheduled", branchId: br.id, capacity: 24,
        instructorId: INSTRUCTORS.find((x) => x.schoolId === s.id)?.id,
        attendees: enrolments.filter((e) => e.schoolId === s.id && e.stage !== "licensed").map((e) => e.studentId),
      });
    }
  }
  for (const e of enrolments) {
    if (e.stage !== "training" && e.stage !== "trial") continue;
    const perWeek = e.schoolId === "sch-01" ? 2 : 1;
    for (let d = -21; d <= 21; d++) {
      const day = addDays(t0, d);
      if (day.getDay() === 0) continue; // closed on Sundays
      if (r() > perWeek / 6) continue;
      const status: CalEvent["status"] = d < 0 ? (r() < 0.08 ? "no_show" : "completed") : "scheduled";
      tryPlace(e, day, status);
    }
  }
  // Make sure the demo student has visible lessons this week and next
  for (const d of [0, 2, 5, 9]) {
    const day = addDays(t0, d);
    if (day.getDay() === 0) continue;
    const already = events.some((ev) => ev.studentId === "stu-01" && ev.schoolId === "sch-01" && isoDay(ev.start) === isoDay(day));
    if (!already) tryPlace(enrolments[0], day, "scheduled");
  }
  for (const d of [1, 6]) tryPlace(enrolments[enrolments.length - 1], addDays(t0, d), "scheduled");
  // Instructor demo: make sure Chandani has a full-looking today
  for (const e of enrolments.filter((x) => x.instructorId === "ins-02" && x.stage === "training").slice(0, 4)) {
    if (!events.some((ev) => ev.enrolmentId === e.id && isoDay(ev.start) === isoDay(t0))) tryPlace(e, t0, "scheduled");
  }

  // Simulator session (Kelani) and exam events
  events.push({ id: id(), schoolId: "sch-03", type: "simulator", title: "Simulator — night driving", start: atTime(addDays(t0, 3), 18).toISOString(), end: atTime(addDays(t0, 3), 19).toISOString(), status: "scheduled", branchId: "br-04", studentId: "stu-28", enrolmentId: "enr-28" });

  for (const e of enrolments) {
    const branch = BRANCHES.find((b) => b.id === e.branchId)!;
    const weekday = (d: Date) => (d.getDay() === 0 ? addDays(d, 1) : d);
    if (e.stage === "written") {
      const day = weekday(addDays(t0, 2 + Math.floor(r() * 9)));
      events.push({ id: id(), schoolId: e.schoolId, type: "written", title: "DMT written exam", start: atTime(day, 9).toISOString(), end: atTime(day, 10).toISOString(), status: "scheduled", studentId: e.studentId, enrolmentId: e.id, note: "DMT Werahera — bring NIC, medical and appointment slip", branchId: branch.id });
    }
    if (e.stage === "medical") {
      const day = weekday(addDays(t0, 1 + Math.floor(r() * 6)));
      events.push({ id: id(), schoolId: e.schoolId, type: "medical", title: "NTMI medical", start: atTime(day, 8, 30).toISOString(), end: atTime(day, 9, 30).toISOString(), status: "scheduled", studentId: e.studentId, enrolmentId: e.id, note: "NTMI, Werahera — bring NIC and spectacles if you wear them" });
    }
    if (e.stage === "trial") {
      const day = weekday(addDays(t0, 3 + Math.floor(r() * 12)));
      const veh = VEHICLES.find((v) => v.schoolId === e.schoolId && v.status === "active");
      events.push({ id: id(), schoolId: e.schoolId, type: "trial", title: "DMT practical trial", start: atTime(day, 8).toISOString(), end: atTime(day, 10).toISOString(), status: "scheduled", studentId: e.studentId, enrolmentId: e.id, instructorId: e.instructorId, vehicleId: veh?.id, note: "Trial vehicle provided by the school. Arrive by 7.30 am." });
      e.trialDate = isoDay(day);
    }
  }

  /* ------------------------------ Payments ----------------------------- */
  const methods: PaymentMethod[] = ["card", "lankaqr", "ezcash", "cash", "bank", "card", "cash"];
  const payments: Payment[] = [];
  let pN = 0;
  for (const e of enrolments) {
    const created = new Date(e.createdAt);
    const deposit = Math.min(e.paid, Math.round(e.total * 0.4 / 500) * 500);
    payments.push({ id: `pay-${++pN}`, enrolmentId: e.id, schoolId: e.schoolId, studentId: e.studentId, amount: deposit, method: pick(r, methods), date: created.toISOString(), status: "paid", ref: `PH-${(48213 + pN * 37).toString(36).toUpperCase()}`, label: "Deposit" });
    const rest = e.paid - deposit;
    if (rest > 0) payments.push({ id: `pay-${++pN}`, enrolmentId: e.id, schoolId: e.schoolId, studentId: e.studentId, amount: rest, method: pick(r, methods), date: addDays(created, 28).toISOString(), status: "paid", ref: `PH-${(48213 + pN * 37).toString(36).toUpperCase()}`, label: "Instalment 1" });
    const bal = e.total - e.paid;
    if (bal > 0 && e.stage !== "licensed") {
      const due = addDays(t0, e.id === "enr-05" || e.id === "enr-13" || e.id === "enr-19" ? -6 : 4 + Math.floor(r() * 20));
      payments.push({ id: `pay-${++pN}`, enrolmentId: e.id, schoolId: e.schoolId, studentId: e.studentId, amount: bal, method: "card", date: due.toISOString(), status: due < t0 ? "overdue" : "due", ref: "—", label: "Final instalment" });
    }
  }

  /* ------------------------------ Reviews ------------------------------ */
  const REVIEW_TEXT = [
    "Chandani miss never shouted once, even when I stalled at the Nugegoda junction three times. Passed on the first attempt.",
    "Booking lessons on the phone is so much easier than calling. I could see exactly when my permit wait ended.",
    "Good value. The three-wheeler package included the trial vehicle, which saved a lot of running around.",
    "My father could see my progress and payments without asking me every day — that alone was worth it.",
    "They taught reverse parking with cones until it was automatic. The trial felt easy after that.",
    "Lessons in Tamil made a huge difference for my mother, who started at 46.",
    "Instructors were on time and the cars were clean. A few slots were full on weekends.",
    "The reminders about my medical expiring saved me a second trip to Werahera.",
    "Clear prices, no surprise charges for the trial day. Recommended.",
    "Motorcycle figure-eight practice on their yard was really useful before the test.",
  ];
  const reviews: Review[] = [];
  let rN = 0;
  for (const s of SCHOOLS.filter((x) => x.status === "active")) {
    const n = s.id === "sch-01" ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const author = NAMES[(rN * 7 + 3) % NAMES.length];
      reviews.push({
        id: `rev-${++rN}`, schoolId: s.id, author: author[0].split(" ")[0] + " " + author[0].split(" ")[1][0] + ".", town: author[3],
        rating: i === 2 ? 4 : 5, text: REVIEW_TEXT[(rN * 3) % REVIEW_TEXT.length], date: addDays(t0, -(5 + rN * 6)).toISOString(), cls: s.classes[i % s.classes.length],
      });
    }
  }

  const schools = SCHOOLS.map((s) => (s.id === "sch-08" ? { ...s, appliedAt: addDays(t0, -2).toISOString() } : s));

  return {
    schools,
    branches: BRANCHES,
    instructors: INSTRUCTORS,
    vehicles: VEHICLES.map((v) =>
      v.id === "veh-03" ? { ...v, insuranceExpiry: isoDay(addDays(t0, 19)) } : v.id === "veh-06" ? { ...v, maintenanceReason: "Gearbox repair", maintenanceSince: isoDay(addDays(t0, -3)) } : v,
    ),
    packages: PACKAGES,
    students,
    enrolments,
    events: events.sort((a, b) => a.start.localeCompare(b.start)),
    payments,
    reviews,
    leads: [],
    notices: [],
    ...seedExpenses(t0),
  };
}
