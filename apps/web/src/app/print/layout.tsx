import type { Metadata } from "next";

/* the tab reads the page (round8-qa.md B17); the root layout's template appends " · T-DJ" */
export const metadata: Metadata = { title: "Set list" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
