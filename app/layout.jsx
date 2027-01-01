import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

//custom libs
import { ToastProvider } from "@/context/ToastContext";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ProfileProvider } from "@/context/ProfileContext";
import { ConnectionsProvider } from "@/context/ConnectionsContext";
import PwaRegister from "@/components/PwaRegister";
import CustomCursor from "@/components/CustomCursor";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  weight: ["400", "500", "600", "700"],
  display: "swap",
  subsets: ["latin"],
});

export const metadata = {
  title: "OneMe - Your Digital Identity",
  description:
    "One link for your digital identity. Create, customize, and share your personal profile, social links, and contact information.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "OneMe",
    statusBarStyle: "black-translucent",
  },
};

export default async function RootLayout({ children }) {
  // Reading request headers opts the layout into dynamic rendering so Next.js
  // injects the per-request CSP nonce from proxy.js onto framework scripts.
  await headers();
  return (
    <html
      suppressHydrationWarning
      lang="en"
      className={`
        ${geistSans.variable} 
        ${geistMono.variable} 
        h-full 
        antialiased
        text-sans
        bg-bg-primary
        text-text-primary
        `}
    >
      <body
        className="
          min-h-full 
          flex flex-col
        "
      >
        <ToastProvider>
          <AuthProvider>
            <ProfileProvider>
              <ConnectionsProvider>
                <ThemeProvider>
                  <PwaRegister />
                  <CustomCursor />
                  {children}
                </ThemeProvider>
              </ConnectionsProvider>
            </ProfileProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
