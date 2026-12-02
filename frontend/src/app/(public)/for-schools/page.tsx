import type { Metadata } from "next";
import { ForSchools } from "./ForSchools";

export const metadata: Metadata = { title: "For driving schools" };

export default function ForSchoolsPage() {
  return <ForSchools />;
}
