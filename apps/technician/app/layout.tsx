import type { Metadata, Viewport } from "next";
import { Inter, Kantumruy_Pro } from "next/font/google";
import { LocaleProvider } from "@fixnear/ui/i18n";
import { ToastProvider } from "@fixnear/ui";
import { CommsProvider } from "@fixnear/comms";
import { getLocale } from "@/lib/locale";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const khmer = Kantumruy_Pro({ subsets: ["khmer", "latin"], variable: "--font-khmer", display: "swap" });

export const metadata: Metadata = {
  title: { default: "FixNear Pro", template: "%s · FixNear Pro" },
  description: "FixNear KH technician workspace — requests, jobs and earnings.",
  applicationName: "FixNear Pro",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0F3D2E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${khmer.variable}`}>
      <body>
        <LocaleProvider initialLocale={locale}>
          <ToastProvider>
            {/* Session + calls for every page, including /sign-in. */}
            <CommsProvider>{children}</CommsProvider>
          </ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
