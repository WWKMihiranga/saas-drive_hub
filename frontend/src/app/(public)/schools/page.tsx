import { Suspense } from "react";
import type { Metadata } from "next";
import { getSchoolList } from "@/lib/data/public";
import { SchoolSearch } from "./SchoolSearch";

export const metadata: Metadata = { title: "Find a driving school" };

export default async function SchoolsPage() {
  const schools = await getSchoolList();
  return (
    <Suspense>
      <SchoolSearch schools={schools} />
    </Suspense>
  );
}
