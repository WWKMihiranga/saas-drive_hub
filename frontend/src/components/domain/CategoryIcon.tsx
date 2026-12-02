import { Bike, Bus, BusFront, Car, Container, Forklift, Motorbike, Tractor, Truck } from "lucide-react";
import type { LicenceCategory } from "@/lib/types";
import { cn } from "@/lib/format";
import { CATEGORY, categoriesOf } from "@/lib/licence";
import type { Package } from "@/lib/types";
import { ClassIcon } from "./bits";

/** The pictogram printed next to each category on the licence card, in lucide's line style. */
export function CategoryIcon({ code, className }: { code: LicenceCategory; className?: string }) {
  const I = { A1: Bike, A: Motorbike, B: Car, C1: Truck, C: Truck, CE: Container, D1: BusFront, D: Bus, DE: Bus, G1: Tractor, G: Tractor, J: Forklift }[code as Exclude<LicenceCategory, "B1">];
  if (code === "B1") return <ClassIcon cls="B1" className={className} />;
  return <I className={className} aria-hidden />;
}

/** "B · A1 · A" as small chips with their icons (package cards, lists). */
export function CategoryChips({ pkg, className, size = "sm" }: { pkg: Pick<Package, "cls" | "categories">; className?: string; size?: "xs" | "sm" }) {
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="Licence categories">
      {categoriesOf(pkg).map((c) => (
        <li key={c} title={`${c}: ${CATEGORY[c].name}`} className={cn("inline-flex items-center gap-1 rounded-full bg-base-200 font-semibold text-base-content", size === "xs" ? "h-6 px-2 text-[0.7rem]" : "h-7 px-2.5 text-xs")}>
          <CategoryIcon code={c} className={size === "xs" ? "size-3" : "size-3.5"} />
          {c}
          <span className="sr-only"> {CATEGORY[c].name}</span>
        </li>
      ))}
    </ul>
  );
}
