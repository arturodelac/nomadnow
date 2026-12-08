import type { Metadata, Viewport } from "next";
import { Archivo_Black, Barlow_Condensed, Inter } from "next/font/google";
import { I18nProvider } from "@/i18n/I18nProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const archivoBlack = Archivo_Black({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-archivo-black",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  weight: ["600", "700", "800"],
  subsets: ["latin"],
  variable: "--font-barlow-condensed",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NomadNow",
  description: "Connect with neighbors in the Nomad building",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "NomadNow",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#4A82A0",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${inter.variable} ${archivoBlack.variable} ${barlowCondensed.variable}`}
    >
      <body className="font-sans antialiased">
        <div className="hidden ios-status-bar-cap" aria-hidden="true" />
        <I18nProvider>
          <div className="fixed inset-0 sm:static sm:min-h-dvh w-full flex justify-center sm:py-4">
            <div className="relative w-full h-full sm:max-w-[430px] sm:h-[min(860px,calc(100dvh-2rem))] bg-[#4A82A0] sm:rounded-[34px] sm:shadow-2xl overflow-hidden flex flex-col">
              {children}
            </div>
          </div>
        </I18nProvider>
      </body>
    </html>
  );
}
