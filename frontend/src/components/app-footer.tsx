"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";

const GITHUB_URL = "https://github.com/ckmfuertes/kwentai";

export function AppFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/bills")) {
    return null;
  }

  return (
    <footer className="bg-gradient-to-br from-[#0b4f44] to-[#07322b] px-5 py-6 text-white">
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-md text-[15px] font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <BrandMark inverted />
          <span>KwentAI</span>
        </Link>

        <nav aria-label="Footer" className="flex items-center gap-5">
          <Link
            href="/login"
            className="rounded-sm text-[13.5px] font-medium text-[#e2f3ee] underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Log in
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded-sm text-[13.5px] font-medium text-[#e2f3ee] underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
