"use client";
import { useEffect } from "react";
import { recordCrash } from "@/lib/crash/log";

/**
 * The root layout itself failed: nothing of the app is on screen, so this page stands alone (its own html, plain
 * styles, English). The failure is recorded on the device; Settings → About shows it after the reload.
 */
export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#0b0a10",
          color: "#f2efe9",
          font: "16px/1.4 -apple-system, system-ui, sans-serif",
        }}
      >
        <div style={{ maxWidth: 360, padding: 24, textAlign: "center" }} data-testid="global-error">
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>T-DJ needs to restart</h1>
          <p style={{ opacity: 0.7, margin: "0 0 20px" }}>
            Something went wrong. Your nights are saved on this device. A report was kept under Settings,
            About.
          </p>
          <button
            type="button"
            onClick={() => {
              reset();
              location.reload();
            }}
            style={{
              minHeight: 44,
              padding: "0 20px",
              borderRadius: 22,
              border: 0,
              background: "#c9426a",
              color: "#fff",
              font: "inherit",
              fontWeight: 600,
            }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
