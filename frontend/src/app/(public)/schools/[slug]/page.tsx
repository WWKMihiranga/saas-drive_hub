import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSchoolProfile, getSchoolReviews, staticSchoolSlugs } from "@/lib/data/public";
import { SchoolProfile } from "./SchoolProfile";

export function generateStaticParams() {
  return staticSchoolSlugs();
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getSchoolProfile(slug);
  return { title: p ? `${p.school.name}, ${p.school.town}` : "Driving school" };
}

export default async function SchoolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [profile, reviews] = await Promise.all([getSchoolProfile(slug), getSchoolReviews(slug)]);
  if (!profile) notFound();
  return <SchoolProfile data={profile} reviews={reviews} />;
}
