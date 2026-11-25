"use client";

import React from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="bg-[#0C0E12] text-[#F8FAFC] min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-2xl bg-[#14181D] border border-[#222933] text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-950/40 border border-red-800/40 text-red-400 flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <h2 className="text-xl font-bold text-white">Application Exception</h2>
          <p className="text-xs text-[#94A3B8]">
            An unexpected error occurred. You can retry the operation or return to the dashboard.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => reset()}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#10B981] hover:bg-[#10B981]/80 transition-all"
            >
              Try Again
            </button>
            <a
              href="/dashboard"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-[#94A3B8] hover:text-white border border-[#222933]"
            >
              Dashboard
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}

