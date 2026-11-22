import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#080D1B] text-[#E8ECF6] flex flex-col items-center justify-center p-6 text-center">
      <h1 className="text-6xl font-black text-[#4F7CFF] mb-4">404</h1>
      <h2 className="text-xl font-bold text-white mb-2">Page Not Found</h2>
      <p className="text-sm text-[#94A3B8] mb-6 max-w-md">
        The requested page does not exist or has been moved.
      </p>
      <Link
        href="/"
        className="px-6 py-2.5 rounded-xl font-semibold text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110"
      >
        Return to Home
      </Link>
    </div>
  );
}

