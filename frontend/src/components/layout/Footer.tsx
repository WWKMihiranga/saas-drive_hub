"use client";
import Link from "next/link";
import { Logo } from "@/components/ui/Brand";
import { useT } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { RotateCcw, Play } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { SPLASH_KEY } from "@/components/splash/Splash";

export function Footer() {
  const t = useT();
  const reset = useDemo((s) => s.resetDemo);
  return (
    <footer className="bg-band text-band-fg">
      <div className="mx-auto grid max-w-[75rem] gap-10 px-4 py-14 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] lg:px-8">
        <div>
          <Logo inverted />
          <p className="mt-4 max-w-xs text-sm text-white/70">
            One place to find a registered driving school, book lessons and track every step to your licence.
          </p>
        </div>
        <FooterCol title="Learners" links={[["/schools/", "Find a school"], ["/licence-guide/", "Licence guide"], ["/login/", "Student login"]]} />
        <FooterCol title="Schools" links={[["/for-schools/", "Why DriveHub"], ["/for-schools/#plans", "Plans"], ["/for-schools/#demo", "Book a demo"]]} />
        <FooterCol title="About" links={[["/credits/", "Photo credits"], ["/licence-guide/#faq", "Questions"]]} />
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[75rem] flex-col gap-3 px-4 py-5 text-xs text-white/60 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p className="flex-1">{t("footer.demo")} © 2026 DriveHub LK.</p>
          <div className="flex gap-2">
            <button
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 hover:bg-white/10"
              onClick={() => {
                try {
                  sessionStorage.removeItem(SPLASH_KEY);
                } catch {}
                window.scrollTo({ top: 0 });
                window.dispatchEvent(new Event("dh:replay-splash"));
              }}
            >
              <Play className="size-3.5" aria-hidden /> Replay intro
            </button>
{/* Demo data lives in the browser only in mock mode; in api mode it is in the database. */}
            {!USE_API && (
            <button
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 hover:bg-white/10"
              onClick={() => {
                reset();
                toast("Demo data reset", "Bookings, payments and enrolments are back to the starting sample.", "info");
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden /> Reset demo data
            </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="t-eyebrow text-primary">{title}</p>
      <ul className="mt-4 space-y-2.5 text-sm">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="text-white/80 hover:text-white">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
