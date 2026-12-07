import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible } from "next/font/google";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Sage Mentors", template: "%s · Sage Mentors" },
  description: "The Sage Mentors team workspace.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Sage Mentors", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FAF8F5",
};

// Applies Focus mode before the first paint, so the page never flashes.
const focusScript = `try{if(localStorage.getItem('sm-focus')==='on')document.documentElement.dataset.focus='on'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={atkinson.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: focusScript }} />
      </head>
      <body className="min-h-screen max-w-full overflow-x-clip bg-paper font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
