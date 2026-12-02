import type { Metadata } from "next";
import { GuideContent } from "./GuideContent";

export const metadata: Metadata = { title: "Licence guide" };

export default function GuidePage() {
  return <GuideContent />;
}
