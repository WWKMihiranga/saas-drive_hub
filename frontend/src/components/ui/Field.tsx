import { cn } from "@/lib/format";

/**
 * Label + control + error (or hint), as on the enrolment form. Give the control `id={id}` and
 * `aria-invalid` / `aria-describedby={describedBy(id, error)}` so screen readers announce the error.
 */
export function Field({ label, id, error, hint, required, className, children }: { label: string; id: string; error?: string; hint?: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
        {required && <Required />}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 text-sm text-error">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}

/**
 * Marks a field the form can't be saved without: a small asterisk in the brand's accent ink (not the
 * error red, which means something went wrong), read out as "required". Optional fields say "(optional)".
 */
export function Required() {
  return (
    <>
      <span className="ms-0.5 text-accent-text" aria-hidden>
        *
      </span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

export const describedBy = (id: string, error?: string) => (error ? `${id}-err` : undefined);

/** Two-option segmented control (manual / automatic), styled like the payment-method picker. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="min-w-0">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cn("h-12 rounded-xl border text-sm", value === v ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300")}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
