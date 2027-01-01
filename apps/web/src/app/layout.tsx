import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import { Suspense } from "react";
import { NavTrail } from "@/components/NavTrail";
import "./globals.css";
import "./motion.css";
import "./redesign-phone.css";
import "./redesign-content.css";
import "./redesign-mac.css";
import "./redesign-motion.css";
import "./redesign-glass.css";
import "./redesign-pages.css";
import "./redesign-ios.css";
import "./colour-tokens.css";
import "./text-reflow.css";
import { UpdateWatch } from "@/components/About";
import { Boot } from "@/components/Boot";
import { CrashReporter } from "@/components/CrashReports";
import { DeleteNights } from "@/components/DeleteNights";
import { EditGuide } from "@/components/EditGuide";
import { EditKeys } from "@/components/EditKeys";
import { GlobalToast } from "@/components/GlobalToast";
import { IconSprite } from "@/components/Icons";
import { InsertSheet } from "@/components/InsertSheet";
import { LocaleRoot } from "@/components/LocaleRoot";
import { MiniPlayer } from "@/components/MiniPlayer";
import { Motion } from "@/components/Motion";
import { Nav } from "@/components/Nav";
import { NightActions } from "@/components/NightActions";
import { ToolbarProvider } from "@/components/PageHeader";
import { PageTransition } from "@/components/PageTransition";
import { PlaylistSync } from "@/components/PlaylistSync";
import { PowerSync } from "@/components/PowerSaver";
import { PrelistenSheet } from "@/components/PrelistenSheet";
import { PrintCommand } from "@/components/PrintCommand";
import { PlayerDock } from "@/components/player/PlayerDock";
import { RequestSheet } from "@/components/RequestSheet";
import { RoomSync } from "@/components/RoomSync";
import { RuleConfirmSheet } from "@/components/RuleConfirmSheet";
import { SongHosts } from "@/components/song/SongHosts";
import { ThemeSync } from "@/components/ThemeSync";
import { TitleTips } from "@/components/ui/TitleTips";
import { Welcome } from "@/components/Welcome";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans-loaded", display: "swap" });
const serif = Fraunces({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-serif-loaded",
  display: "swap",
});

/**
 * Every page renders on the server per request: the prerendered RSC payloads (`?_rsc=` prefetches) were 404 on the
 * CloudFront deployment because the static route cache was not served from the function; a dynamic app answers
 * them from the same Lambda that serves the HTML and the API.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // per page: "Compose · TDJ", "History · TDJ"… (round8-qa.md B17); route layouts set the page part
  title: { default: "Compose · T-DJ", template: "%s · T-DJ" },
  applicationName: "T-DJ — Tango DJ playlist composer",
  description:
    "Compose milonga sets: tandas, cortinas and a night-long energy arc from a 21,000-recording golden-age index. Export to Spotify, Rekordbox, Traktor, M3U.",
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "T-DJ", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0a10" },
  ],
  width: "device-width",
  initialScale: 1,
  // round 23: never zoom out past the layout width (a zoom-out showed the web view's black beyond the page);
  // zooming in stays available
  minimumScale: 1,
  viewportFit: "cover",
};

/* Applies the saved theme / reduce-transparency choice before first paint so there is no flash; then the macOS
   window's title bar (the app draws under it) and the sidebar's saved width / collapsed state; and (wave 3) hides
   the page until the LocaleRoot renders it in Turkish when the language setting (or Auto) asks for Turkish; and
   marks a device without notifications, so Settings never draws (then removes) the row that needs them. */
const themeScript = `try{var s=JSON.parse(localStorage.getItem("tdj-v1")).state.settings;var e=document.documentElement;if(s.theme&&s.theme!=="auto")e.dataset.theme=s.theme;if(s.theme==="dark")e.classList.add("dark");if(s.reduceGlass)e.classList.add("reduce-glass")}catch(_){}try{if(location.pathname.indexOf("/booth")===0){var q={};try{q=JSON.parse(localStorage.getItem("tdj-v1")).state.settings||{}}catch(_){}var d=q.boothDark===true||q.theme==="dark"||(q.theme!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var h=document.documentElement;h.dataset.theme=d?"dark":"light";h.classList.toggle("dark",d)}}catch(_){}try{if(localStorage.getItem("tdj-power")==="on")document.documentElement.classList.add("power-saver")}catch(_){}try{var n=window.__TDJ_NATIVE__;if(n&&n.titleBar==="overlay")document.documentElement.classList.add("titlebar-overlay")}catch(_){}try{var b=JSON.parse(localStorage.getItem("tdj-sidebar"));var r=document.documentElement;if(b.collapsed)r.dataset.sidebar="collapsed";if(b.w>=200&&b.w<=360)r.style.setProperty("--sidebar-open-w",b.w+"px")}catch(_){}try{var l=(JSON.parse(localStorage.getItem("tdj-v1")||"{}").state||{}).settings;l=l&&l.language;var z=l==="tr"||l==="en"?l:"en";if(!l||l==="auto"){var g=(navigator.languages||[navigator.language]);for(var i=0;i<g.length;i++){var c=String(g[i]).toLowerCase().split(/[-_]/)[0];if(c==="tr"||c==="en"){z=c;break}}}if(z!=="en"){document.documentElement.classList.add("i18n-pending");document.documentElement.lang=z;setTimeout(function(){document.documentElement.classList.remove("i18n-pending")},4000)}}catch(_){}try{if(!("Notification" in window))document.documentElement.classList.add("no-notify")}catch(_){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${serif.variable}`}>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: constant string defined above, no user input */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <div className="ambient" aria-hidden />
        {/* the Mac app's title-bar strip over every layer: drags the window, keeps clicks off the traffic lights */}
        <div className="titlebar-drag" data-tauri-drag-region data-testid="titlebar-drag" aria-hidden />
        <IconSprite />
        <ThemeSync />
        <PowerSync />
        <CrashReporter />
        <Boot />
        <RoomSync />
        <LocaleRoot>
          <ToolbarProvider>
            <Nav />
            <div className="scroll-edge-bottom sm:hidden" aria-hidden />
            <main className="mx-auto w-full max-w-[720px] px-4 pb-[var(--bottom-chrome)] pt-2 sm:px-6 sm:pb-16 lg:mx-0 lg:ml-[var(--sidebar-w)] lg:w-auto lg:max-w-none lg:px-8 lg:pt-0">
              <div className="page-col lg:mx-auto lg:max-w-[var(--col-max,1320px)]">
                <Motion>
                  <PageTransition>{children}</PageTransition>
                </Motion>
              </div>
            </main>
            <MiniPlayer />
            <PlayerDock />
            <PlaylistSync />
            <GlobalToast />
            <PrelistenSheet />
            <UpdateWatch />
            <Welcome />
            <EditKeys />
            <RuleConfirmSheet />
            <Suspense>
              <SongHosts />
            </Suspense>
            <Suspense>
              <NavTrail />
            </Suspense>
            <EditGuide />
            <InsertSheet />
            <RequestSheet />
            <DeleteNights />
            <NightActions />
            <TitleTips />
            <PrintCommand />
          </ToolbarProvider>
        </LocaleRoot>
      </body>
    </html>
  );
}
