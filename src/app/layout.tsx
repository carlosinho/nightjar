import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Nav, NavLinks } from "@/components/nav";
import { PaletteSelect } from "@/components/palette-select";
import { themeScript } from "@/components/theme";
import { ThemeToggle } from "@/components/theme-toggle";
import { configuredPassword } from "@/lib/auth";
import { APP_VERSION } from "@/lib/version";
import logo from "./icon.png";
import { logout } from "./login/actions";
import { isSignedIn } from "./session";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Nightjar",
  description: "A quiet watchlist for TV shows and movies",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-background/80 backdrop-blur">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <Image src={logo} alt="" width={40} height={40} loading="eager" />
              <span className="sr-only sm:not-sr-only">Nightjar</span>
            </Link>
            <div className="flex items-center gap-1">
              <Suspense fallback={<NavLinks />}>
                <Nav />
              </Suspense>
              <PaletteSelect />
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
        <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-baseline gap-x-4 gap-y-2 px-4 py-6 text-xs text-muted">
          <Suspense fallback={null}>
            <LogOut />
          </Suspense>
          <Link href="/data" className="underline hover:text-foreground">
            Export / import
          </Link>
          <p>v{APP_VERSION}</p>
          <p>
            Data and images from{" "}
            <a href="https://www.themoviedb.org/" className="underline" target="_blank" rel="noreferrer">
              TMDB
            </a>
            . This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </footer>
      </body>
    </html>
  );
}

/** Only shown when a password is set and this browser is signed in. A form, not a link, so a prefetch can't sign you out. */
async function LogOut() {
  await connection();
  if (!configuredPassword() || !(await isSignedIn())) return null;
  return (
    <form action={logout}>
      <button type="submit" className="underline hover:text-foreground">
        Log out
      </button>
    </form>
  );
}
