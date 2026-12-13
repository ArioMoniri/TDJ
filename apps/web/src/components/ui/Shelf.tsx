import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/**
 * 2026-12 (the redesign of the browsing pages): a section the way a music library draws one — a bold title with an
 * optional "See all" beside it, and under it a row of peers (orchestras, nights) that scrolls sideways and snaps to
 * each card. The row is a native scroller (no script, no transform), so it costs nothing in the calm modes; on a
 * phone it runs to the screen's edges and its first card lines up with the text above it (redesign-content.css).
 */
export function Shelf({
  title,
  action,
  footer,
  children,
  testId,
  label,
}: {
  title: ReactNode;
  /** the trailing "See all" (a SectionAction, a link) */
  action?: ReactNode;
  footer?: ReactNode;
  /** one <li> per card */
  children: ReactNode;
  testId?: string;
  /** the list's name for assistive tech when the title is not a string */
  label?: string;
}) {
  return (
    <section className="shelf min-w-0" data-testid={testId}>
      <SectionHead title={title} action={action} />
      <ul className="shelf-row" aria-label={label ?? (typeof title === "string" ? title : undefined)}>
        {children}
      </ul>
      {footer && <p className="section-foot">{footer}</p>}
    </section>
  );
}

/** a section's title (title 3, bold, the primary colour) with its trailing action on the same line */
export function SectionHead({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="shelf-head">
      <h2 className="shelf-title">{title}</h2>
      {action}
    </div>
  );
}

/** the "See all" beside a section title: accent-coloured text with a chevron, a 44 px target */
export function SectionAction({
  children,
  onClick,
  testId,
}: {
  children: ReactNode;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button type="button" className="shelf-action" onClick={onClick} data-testid={testId}>
      {children}
      <ChevronRight size={16} strokeWidth={2.5} aria-hidden />
    </button>
  );
}

/** the cards a shelf will show, while they load: still shapes on the surface (`.skeleton` breathes on opacity only) */
export function ShelfSkeleton({
  n = 6,
  round = false,
  label,
}: {
  n?: number;
  round?: boolean;
  label: string;
}) {
  return (
    <div className="shelf-row" role="status" aria-busy="true" aria-label={label} data-testid="shelf-skeleton">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="shelf-card" aria-hidden>
          <span className={`shelf-art skeleton ${round ? "shelf-art-round" : ""}`} />
          <span className="skeleton mt-2 block h-3 w-4/5" />
          <span className="skeleton mt-1.5 block h-2.5 w-1/2" />
        </span>
      ))}
    </div>
  );
}
