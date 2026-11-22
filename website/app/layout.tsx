import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RetailIQ — AI Sales Forecasting & Inventory Intelligence",
  description:
    "Production-grade recursive time-series forecasting with HistGradientBoosting, calendar-aligned lag engineering, and automated replenishment planning.",
  keywords: [
    "Retail Sales Forecasting",
    "Time Series Machine Learning",
    "HistGradientBoosting",
    "Inventory Intelligence",
    "Rossmann Benchmark",
    "RetailIQ",
  ],
  authors: [{ name: "Autonomous Engineering Team" }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark scroll-smooth" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="min-h-screen bg-[#080D1B] text-[#E8ECF6] antialiased selection:bg-[#4F7CFF] selection:text-white" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
