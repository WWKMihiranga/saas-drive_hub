import { Hero } from "@/components/home/Hero";
import { CategoryShowcase, HowItWorks, JourneyPreview, Reviews, SchoolsCta, SchoolsNear, StatsStrip } from "@/components/home/Sections";
import { getFeaturedReviews, getPublicStats, getSchoolList } from "@/lib/data/public";

export default async function HomePage() {
  const [stats, schools, reviews] = await Promise.all([getPublicStats(), getSchoolList(), getFeaturedReviews()]);
  return (
    <>
      <Hero />
      <StatsStrip stats={stats} />
      <CategoryShowcase stats={stats} />
      <HowItWorks />
      <SchoolsNear schools={schools} />
      <JourneyPreview />
      <Reviews items={reviews} />
      <SchoolsCta />
    </>
  );
}
