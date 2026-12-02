import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getSchoolProfile, staticSchoolSlugs } from "@/lib/data/public";
import { EnrolFlow } from "./EnrolFlow";

export function generateStaticParams() {
  return staticSchoolSlugs();
}

export const metadata = { title: "Enrol" };

export default async function EnrolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await getSchoolProfile(slug);
  if (!profile) notFound();
  return (
    <Suspense>
      <EnrolFlow school={profile.school} packages={profile.packages} />
    </Suspense>
  );
}
