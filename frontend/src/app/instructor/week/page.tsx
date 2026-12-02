"use client";
import { useState } from "react";
import { useDemo } from "@/lib/store";
import { CalendarView } from "@/components/domain/CalendarView";
import { EventDetails } from "@/components/domain/EventDetails";
import { PageHeader } from "@/components/domain/portal";
import type { CalEvent } from "@/lib/types";

export default function InstructorWeek() {
  const data = useDemo((s) => s.data);
  const insId = useDemo((s) => s.session.instructorId);
  const [sel, setSel] = useState<CalEvent | null>(null);
  const events = data.events.filter((e) => e.instructorId === insId && e.status !== "cancelled");
  return (
    <>
      <PageHeader eyebrow="Your lessons and classes" title="Week" />
      <CalendarView events={events} onSelect={setSel} subtitle={(ev) => data.students.find((s) => s.id === ev.studentId)?.name ?? ev.note} />
      <EventDetails ev={sel} onClose={() => setSel(null)} audience="instructor" />
    </>
  );
}
