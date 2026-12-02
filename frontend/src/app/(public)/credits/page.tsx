import type { Metadata } from "next";
import { PHOTOS } from "@/lib/media";

export const metadata: Metadata = { title: "Photo credits" };

export default function CreditsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
      <p className="t-eyebrow text-accent-text">Credits</p>
      <h1 className="t-h1 mt-2 uppercase">Photo credits</h1>
      <p className="mt-3 text-muted">Photos from Unsplash, used under the Unsplash License. Thank you to the photographers.</p>
      <ul className="mt-8 divide-y divide-base-300 border-y border-base-300">
        {Object.entries(PHOTOS).map(([k, p]) => (
          <li key={k} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
            <span>{p.alt}</span>
            <a href={p.page} className="text-sm font-medium underline decoration-primary decoration-2 underline-offset-4">
              {p.author} on Unsplash
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
