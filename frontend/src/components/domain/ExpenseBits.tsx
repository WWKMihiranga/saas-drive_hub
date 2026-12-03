import { BadgePercent, Banknote, Building2, CreditCard, Ellipsis, Fuel, Landmark, PenLine, ReceiptText, ShieldCheck, Users, Wrench, Zap } from "lucide-react";
import { CATEGORY_LABEL, EXPENSE_METHOD_LABEL } from "@/lib/expenses";
import { cn } from "@/lib/format";
import type { ExpenseCategory, ExpenseMethod } from "@/lib/types";

export const CATEGORY_ICON: Record<ExpenseCategory, typeof Fuel> = {
  rent: Building2,
  utilities: Zap,
  stationery: PenLine,
  fuel: Fuel,
  maintenance: Wrench,
  insurance: ShieldCheck,
  salary: Users,
  bank_charges: BadgePercent,
  other: Ellipsis,
};

export const EXPENSE_METHOD_ICON: Record<ExpenseMethod, typeof Fuel> = { cash: Banknote, bank: Landmark, card: CreditCard, cheque: ReceiptText };

/** Neutral chip with the category's icon (ink on grey, never tinted like its background). */
export function CategoryChip({ category, className }: { category: ExpenseCategory; className?: string }) {
  const Icon = CATEGORY_ICON[category];
  return (
    <span className={cn("inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full bg-base-200 dark:bg-base-300 px-2.5 text-xs font-medium text-base-content", className)}>
      <Icon className="size-3.5" aria-hidden />
      {CATEGORY_LABEL[category]}
    </span>
  );
}

export function ExpenseMethodChip({ method }: { method: ExpenseMethod }) {
  const Icon = EXPENSE_METHOD_ICON[method];
  return (
    <span className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full bg-base-200 dark:bg-base-300 px-2.5 text-xs font-medium text-base-content">
      <Icon className="size-3.5" aria-hidden />
      {EXPENSE_METHOD_LABEL[method]}
    </span>
  );
}

/** Square icon tile for a category (lists and cards). */
export function CategoryIconTile({ category, className }: { category: ExpenseCategory; className?: string }) {
  const Icon = CATEGORY_ICON[category];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl bg-base-200 dark:bg-base-300 text-base-content", className)}>
      <Icon className="size-[1.1rem]" aria-hidden />
    </span>
  );
}
