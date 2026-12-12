import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { AgentationDevtools } from "@/components/dev/AgentationDevtools";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "SyllabusGPT — Your Personal Study Space",
  description:
    "Organize study files, explore sample course answers, and keep source references and study history together in one workspace.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${plusJakartaSans.variable} scroll-smooth antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#F8F7FF] text-[#17152D] selection:bg-violet-100 selection:text-violet-950"
      >
        <ClerkProvider>
          {children}
          {process.env.NODE_ENV === "development" ? <AgentationDevtools /> : null}
        </ClerkProvider>
      </body>
    </html>
  );
}
