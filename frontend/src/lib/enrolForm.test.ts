import { describe, expect, it } from "vitest";
import { EMPTY_DETAILS, checkDetails, cleanNic, dobFromNic, formatMobile, normalizeMobile, routeEnrolError, type EnrolDetails } from "./enrolForm";
import { FRESH_START } from "./rules";

const now = new Date("2026-12-02T10:00:00");
const ctx = { heavy: false, start: FRESH_START, prior: { category: "" as const, date: "" }, now };
const good: EnrolDetails = { ...EMPTY_DETAILS, name: "Nimali Perera", nic: "200112345678", dob: "2001-05-02", phone: "077 123 4567", consent: true };

describe("normalizeMobile / formatMobile", () => {
  it("accepts the ways people type a Sri Lankan mobile", () => {
    for (const p of ["0771234567", "077 123 4567", "771234567", "+94 77 123 4567", "94771234567", "0094771234567", "077-123-4567"]) expect(normalizeMobile(p)).toBe("0771234567");
  });
  it("refuses landlines and short numbers", () => {
    expect(normalizeMobile("0112345678")).toBeNull();
    expect(normalizeMobile("07712345")).toBeNull();
    expect(normalizeMobile("")).toBeNull();
  });
  it("formats as 077 123 4567, leaving anything else as typed", () => {
    expect(formatMobile("+94771234567")).toBe("077 123 4567");
    expect(formatMobile("12ab")).toBe("12ab");
  });
});

describe("dobFromNic", () => {
  it("reads the new 12-digit NIC", () => {
    expect(dobFromNic("200112345678")).toBe("2001-05-02"); // day 123 (Feb counted as 29)
    expect(dobFromNic("200100100000")).toBe("2001-01-01");
  });
  it("reads the old NIC and women's +500 days", () => {
    expect(dobFromNic("985610123v")).toBe("1998-03-01"); // 561 − 500 = day 61 = 1 Mar (Feb counted as 29)
    expect(dobFromNic("98032 0123V")).toBe("1998-02-01");
  });
  it("rejects day numbers that aren't a date", () => {
    expect(dobFromNic("200100012345")).toBeNull(); // day 0
    expect(dobFromNic("200140012345")).toBeNull(); // day 400
    expect(dobFromNic("200106012345")).toBeNull(); // 29 Feb 2001
    expect(dobFromNic("200006012345")).toBe("2000-02-29");
    expect(dobFromNic("12345")).toBeNull();
  });
  it("cleans the NIC as the API stores it", () => expect(cleanNic(" 98032 0123v ")).toBe("980320123V"));
});

describe("checkDetails", () => {
  it("passes a complete form", () => expect(checkDetails(good, ctx)).toEqual({}));
  it("clears an error as soon as the value is fixed", () => {
    expect(checkDetails({ ...good, name: "Nimali" }, ctx).name).toBeTruthy();
    expect(checkDetails({ ...good, name: "Nimali  Perera " }, ctx).name).toBeUndefined();
    expect(checkDetails({ ...good, phone: "077 123" }, ctx).phone).toBeTruthy();
    expect(checkDetails({ ...good, phone: "+94 77 123 4567" }, ctx).phone).toBeUndefined();
  });
  it("checks age and the future", () => {
    expect(checkDetails({ ...good, dob: "2027-01-01" }, ctx).dob).toMatch(/future/);
    expect(checkDetails({ ...good, dob: "2012-01-01" }, ctx).dob).toMatch(/17/);
  });
  it("asks for a guardian under 18, with their own number", () => {
    const minor = { ...good, dob: "2009-06-01" }; // 17
    expect(checkDetails({ ...good, dob: "2010-01-01" }, ctx).guardianName).toBeUndefined(); // under 17: the age error, no guardian yet
    const e = checkDetails(minor, ctx);
    expect(e.guardianName).toBeTruthy();
    expect(e.guardianPhone).toBeTruthy();
    expect(checkDetails({ ...minor, guardianName: "Sunil Perera", guardianPhone: "0771234567" }, ctx).guardianPhone).toMatch(/own number/);
    expect(checkDetails({ ...minor, guardianName: "Sunil Perera", guardianPhone: "0719876543" }, ctx)).toEqual({});
  });
  it("needs consent", () => expect(checkDetails({ ...good, consent: false }, ctx).consent).toBeTruthy());
});

describe("routeEnrolError", () => {
  it("sends a NIC on another number back to the NIC field", () => expect(routeEnrolError("nic-in-use", undefined, 409)).toEqual({ step: 2, field: "nic" }));
  it("sends starting-point and prior-licence problems to step 1", () => {
    expect(routeEnrolError("invalid-parameter", "permitDate", 400)).toEqual({ step: 1, start: "permitDate" });
    expect(routeEnrolError("invalid-parameter", "priorLicenceDate", 400)).toEqual({ step: 1, prior: "date" });
  });
  it("sends an unverified phone to the code step", () => expect(routeEnrolError("phone-not-verified", undefined, 401)).toEqual({ step: 3 }));
  it("shows anything else as an alert, never under the name", () => expect(routeEnrolError("intake-full", undefined, 422)).toEqual({ step: "alert" }));
});
