"use client";
import "./delete-nights.css";
import { t } from "@/lib/i18n";

/**
 * 2026-12 (the owner: "better button of delete positioning and justifying middle"): the actions of a confirmation
 * sheet, Apple style — a full-width filled destructive button, then Cancel as the secondary below it, then the
 * footnote centred. One place for every confirm sheet that asks before it removes or replaces (DeleteNights,
 * NightActions). The sheet itself grows from the control that opened it (components/useSheetDrag.ts,
 * lib/sheetOrigin.ts).
 */
export function ConfirmActions({
  label,
  onConfirm,
  onCancel,
  cancelLabel = t("sheet.cancel"),
  note,
  destructive = true,
  confirmId,
  confirmTestId,
  cancelTestId,
}: {
  label: string;
  onConfirm: () => void;
  onCancel: () => void;
  cancelLabel?: string;
  note?: string;
  destructive?: boolean;
  confirmId?: string;
  confirmTestId?: string;
  cancelTestId?: string;
}) {
  return (
    <div className="confirm-actions">
      <button
        type="button"
        className={`btn confirm-btn ${destructive ? "confirm-destructive" : "btn-primary"}`}
        onClick={onConfirm}
        id={confirmId}
        data-testid={confirmTestId}
      >
        {label}
      </button>
      <button
        type="button"
        className="btn btn-ghost confirm-btn"
        onClick={onCancel}
        data-autofocus
        data-testid={cancelTestId}
      >
        {cancelLabel}
      </button>
      {note && <p className="confirm-note">{note}</p>}
    </div>
  );
}
