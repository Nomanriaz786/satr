import type { Metadata } from "next";
import { Hanken_Grotesk } from "next/font/google";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Satr: every figure points to its rows", template: "%s, Satr" },
  description: "Reads made-up wallet statements. Click any figure to see the rows it came from.",
};

// Applies a saved theme before the first paint, so the page never flashes the wrong one.
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${hanken.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-6">
          <header className="flex items-center justify-between py-3">
            <Link href="/" className="flex min-h-11 items-center gap-2.5 text-[1.35rem] font-bold tracking-tight">
              <Logo />
              Satr
            </Link>
            <nav aria-label="Main" className="flex items-center gap-1 font-medium">
              <Link href="/" className="flex min-h-11 items-center rounded-lg px-3 hover:bg-sheet">Statements</Link>
              <Link href="/evals" className="flex min-h-11 items-center rounded-lg px-3 hover:bg-sheet">Evals</Link>
              <ThemeToggle />
            </nav>
          </header>
          {children}
          <footer className="mt-12 flex flex-wrap items-center justify-between gap-x-8 gap-y-1 text-soft">
            <p>A demo. Every name, number and wallet is made up.</p>
            <p>Built by <a href="https://muhammadnomanriaz.dev" className="link inline-flex min-h-11 items-center text-ink">Muhammad Noman Riaz</a></p>
          </footer>
        </div>
      </body>
    </html>
  );
}

/** A page with one line marked: the same drawing as icon.svg, in theme colours. */
const Logo = () => (
  <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
    <rect x="5" y="2" width="22" height="28" rx="3" fill="var(--ink)" />
    <rect x="2" y="12" width="28" height="8" rx="1.5" fill="var(--mark)" />
    <path d="M10 8h12M10 25h12" stroke="var(--ground)" strokeWidth="2" />
  </svg>
);
