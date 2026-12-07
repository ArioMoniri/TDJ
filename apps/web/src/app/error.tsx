"use client";
import { useEffect } from "react";
import { copyReport } from "@/components/CrashReports";
import { recordCrash } from "@/lib/crash/log";
import { t as tx } from "@/lib/i18n";

/**
 * A page that could not render: the failure is recorded on the device (lib/crash/log.ts) and the DJ gets a calm way
 * back. The header, the tab bar and the player stay (this replaces the page only), so a night that is playing keeps
 * playing.
 */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    recordCrash("render", error, { route: location.pathname });
  }, [error]);
  return (
    <div
      className="mx-auto flex max-w-[420px] flex-col items-center gap-3 py-16 text-center"
      data-testid="page-error"
    >
      <h1 className="text-title3 font-semibold">{tx("crash.page_title")}</h1>
      <p className="text-subhead text-[var(--label-2)]">{tx("crash.page_body")}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn btn-primary min-h-[44px] px-4" onClick={reset}>
          {tx("crash.try_again")}
        </button>
        <button type="button" className="btn btn-ghost min-h-[44px] px-4" onClick={() => void copyReport()}>
          {tx("crash.copy")}
        </button>
      </div>
    </div>
  );
}
