import type { Metadata } from "next";
import { RegisterSchool } from "./RegisterSchool";

export const metadata: Metadata = { title: "Register your driving school" };

export default function RegisterSchoolPage() {
  return <RegisterSchool />;
}
