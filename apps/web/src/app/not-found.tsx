"use client";
import Link from "next/link";
import { t } from "@/lib/i18n";

/** DJ round 5: the 404 page speaks the app's language (Next's own was English in the Turkish UI) */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-title2 font-semibold">{t("notFound.title")}</h1>
      <p className="text-subhead text-[var(--label-2)]">{t("notFound.body")}</p>
      <Link href="/" className="btn btn-primary min-h-11" data-testid="not-found-home">
        {t("notFound.home")}
      </Link>
    </main>
  );
}
