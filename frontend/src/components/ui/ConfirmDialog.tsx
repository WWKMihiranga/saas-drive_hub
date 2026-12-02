"use client";
import { useState } from "react";
import { Dialog } from "./Dialog";

/**
 * "Are you sure?" for actions that are hard to undo (remove, retire, cancel). The confirm button
 * shows a spinner while `onConfirm` runs; the dialog closes when it resolves to anything but false.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  keepLabel = "Keep",
  danger = true,
  onConfirm,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  keepLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<boolean | void> | boolean | void;
  children?: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={onClose} data-autofocus>
            {keepLabel}
          </button>
          <button
            className={`btn h-11 rounded-xl px-6 ${danger ? "btn-error" : "btn-primary"}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await onConfirm();
              setBusy(false);
              if (ok !== false) onClose();
            }}
          >
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            {confirmLabel}
          </button>
        </div>
      }
    >
      {children}
    </Dialog>
  );
}
