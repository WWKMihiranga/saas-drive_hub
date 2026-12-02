"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { useStudentView } from "@/lib/hooks";
import { CalendarView } from "@/components/domain/CalendarView";
import { PageHeader } from "@/components/domain/portal";
import { EventDetails } from "@/components/domain/EventDetails";
import type { CalEvent } from "@/lib/types";

export default function StudentCalendar() {
  const { data, events } = useStudentView();
  const [sel, setSel] = useState<CalEvent | null>(null);
  return (
    <>
      <PageHeader
        eyebrow="All your schools in one place"
        title="Calendar"
        sub="Lessons, theory classes, exams and medicals from every school you're enrolled with."
        actions={
          <Link href="/student/book/" className="btn btn-primary h-11 rounded-xl">
            <CalendarPlus className="size-4" aria-hidden /> Book a lesson
          </Link>
        }
      />
      <CalendarView
        events={events}
        onSelect={setSel}
        subtitle={(ev) => data.schools.find((s) => s.id === ev.schoolId)?.name.split(" ").slice(0, 2).join(" ")}
      />
      <EventDetails ev={sel} onClose={() => setSel(null)} audience="student" />
    </>
  );
}
