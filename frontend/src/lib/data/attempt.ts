"use client";
import { toast } from "@/components/ui/Toast";

/**
 * Runs a store action (sync in mock mode, async in api mode). On failure shows the API's
 * message and returns false, so call sites only show their success toast when it worked.
 */
export async function attempt(action: () => unknown, failTitle = "That didn't work"): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (e) {
    toast(failTitle, e instanceof Error ? e.message : String(e), "warning");
    return false;
  }
}

/**
 * Like {@link attempt}, for forms: an API error about one field (`400` with `parameter`) is handed to
 * `onField` so it shows under that field; anything else is a toast.
 */
export async function attemptForm(action: () => unknown, onField: (field: string, message: string) => void, failTitle = "That didn't work"): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (e) {
    const field = e instanceof Error && "problem" in e ? (e as { problem?: Record<string, unknown> }).problem?.parameter : undefined;
    if (typeof field === "string") onField(field, (e as Error).message);
    else toast(failTitle, e instanceof Error ? e.message : String(e), "warning");
    return false;
  }
}
