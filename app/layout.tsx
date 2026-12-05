import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Malayalam, Anek_Tamil } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

// One family, Anek, for every script on a menu: English, Tamil, Malayalam and Hindi.
// Latin is two small files made from the open-licensed Anek Latin variable font
// (public/fonts/anek-OFL.txt) with fonttools: the text cut (normal width, weights 400 to 700)
// and the wide heading cut (width 118, weights 650 to 800), both limited to the characters
// the site uses, the rupee sign included. Together they are about 53 KB.
const anek = localFont({ src: "../public/fonts/anek-text.woff2", weight: "400 700", variable: "--font-anek", display: "swap" });
const display = localFont({ src: "../public/fonts/anek-display.woff2", weight: "650 800", variable: "--font-anek-display", display: "swap", adjustFontFallback: false });
// The other scripts come from Google Fonts at build time and are served from this site.
// Browsers fetch one only when a page shows that script, so none is preloaded.
const tamil = Anek_Tamil({ subsets: ["tamil"], variable: "--font-anek-tamil", display: "swap", preload: false });
const malayalam = Anek_Malayalam({ subsets: ["malayalam"], variable: "--font-anek-malayalam", display: "swap", preload: false });
const devanagari = Anek_Devanagari({ subsets: ["devanagari"], variable: "--font-anek-devanagari", display: "swap", preload: false });

// The pre-redesign faces, still used by the guest and admin pages (app/legacy.css) until
// those parts are redesigned. Not preloaded, so the homepage never downloads them.
const sans = localFont({
  src: [
    {path:"../public/fonts/font-0.ttf",weight:"400",style:"normal"},
    {path:"../public/fonts/font-1.ttf",weight:"500",style:"normal"},
    {path:"../public/fonts/font-2.ttf",weight:"600",style:"normal"},
    {path:"../public/fonts/font-3.ttf",weight:"700",style:"normal"}
  ],
  variable:"--font-dm-sans",display:"swap",preload:false
});
const serif = localFont({
  src:[
    {path:"../public/fonts/font-4.ttf",weight:"400",style:"italic"},
    {path:"../public/fonts/font-5.ttf",weight:"400",style:"normal"}
  ],
  variable:"--font-dm-serif",display:"swap",preload:false
});
export const metadata: Metadata = {
 title: "GRWSURE | One scan. The whole menu. Orders too.",
 description: "QR menus for restaurants and hotels: guests browse and order from their phone, rate dishes, and you see every order as it arrives.",
 robots: { index: false, follow: false }
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0e1830" };
export default function RootLayout({children}: Readonly<{children:React.ReactNode}>) {
 const fonts=[anek,display,tamil,malayalam,devanagari,sans,serif].map(font=>font.variable).join(" ");
 return <html lang="en" className={fonts}><body>{children}</body></html>;
}
