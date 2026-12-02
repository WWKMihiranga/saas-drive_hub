import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { ago, demoNotices, noticeHref } from "./notices";
import type { Session } from "./types";

const now = new Date("2026-11-16T09:00:00");
const session: Session = { role: "student", studentId: "stu-01", schoolId: "sch-01", instructorId: "ins-02" };

describe("demo notifications", () => {
  it("an exam within 3 days reaches the student, tomorrow's as a warning", () => {
    const data = buildSeed(now);
    const e = data.enrolments.find((x) => x.studentId === "stu-01")!;
    const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();
    data.events.push(
      { id: "x1", schoolId: e.schoolId, type: "written", title: "DMT written exam", start: at(50), end: at(51), status: "scheduled", studentId: "stu-01", enrolmentId: e.id },
      { id: "x2", schoolId: e.schoolId, type: "medical", title: "NTMI medical", start: at(20), end: at(21), status: "scheduled", studentId: "stu-01", enrolmentId: e.id },
      { id: "x3", schoolId: e.schoolId, type: "trial", title: "DMT trial", start: at(100), end: at(101), status: "scheduled", studentId: "stu-01", enrolmentId: e.id },
    );
    const list = demoNotices(data, "student", session, now);
    expect(list.find((n) => n.id === "demo-exam-x1")).toMatchObject({ kind: "exam", tone: "info", title: "Exam coming up" });
    expect(list.find((n) => n.id === "demo-exam-x2")).toMatchObject({ tone: "warning", title: "Exam tomorrow" });
    expect(list.some((n) => n.id === "demo-exam-x3")).toBe(false); // 4 days away: not yet
    expect(list.every((n) => n.ownerId === "stu-01" && !n.read)).toBe(true);
  });

  it("only the school's own expiring documents reach its office", () => {
    const data = buildSeed(now);
    const v = data.vehicles.find((x) => x.schoolId === "sch-01")!;
    v.insuranceExpiry = "2026-11-26";
    const other = data.vehicles.find((x) => x.schoolId !== "sch-01")!;
    other.insuranceExpiry = "2026-11-20";
    const list = demoNotices(data, "owner", session, now);
    expect(list.find((n) => n.id === `demo-doc-${v.id}-insurance`)).toMatchObject({ kind: "vehicle", tone: "warning" });
    expect(list.some((n) => n.id.includes(other.id))).toBe(false);
  });

  it("each kind opens the right page, and times read naturally", () => {
    expect(noticeHref("student", "exam")).toBe("/student/calendar/");
    expect(noticeHref("student", "trial")).toBe("/student/journey/");
    expect(noticeHref("owner", "vehicle")).toBe("/school/vehicles/");
    expect(ago(new Date(now.getTime() - 20 * 60_000).toISOString(), now)).toBe("20 min ago");
    expect(ago(new Date(now.getTime() - 5 * 3_600_000).toISOString(), now)).toBe("5 h ago");
    expect(ago("2026-11-12T10:00:00", now)).toBe("4 days ago");
  });
});
