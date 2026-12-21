"use client";

import { Headphones } from "lucide-react";

import { LandingAuthNavLink } from "@/components/landing/LandingAuthNavLink";
import { openGptSupportChat } from "@/lib/chat/open-support-chat";

export function SpotifySimpleNav({ initialLoggedIn = false }: { initialLoggedIn?: boolean }) {
  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-[#e9f8f2]/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
        <a
          href="/spotify"
          className="font-heading shrink-0 text-[15px] font-semibold tracking-tight text-[#1DB954] md:text-base"
        >
          SPOTIFY STORE
        </a>
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <LandingAuthNavLink
            siteSlug="subs-store"
            initialLoggedIn={initialLoggedIn}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-gray-500 transition-colors hover:bg-white/70 hover:text-gray-800"
          />
          <button
            type="button"
            onClick={() => openGptSupportChat()}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-sm font-medium text-gray-600 shadow-sm transition-colors hover:bg-gray-50"
          >
            <Headphones size={16} className="text-[#1DB954]" aria-hidden />
            <span className="hidden sm:inline">Поддержка</span>
          </button>
        </div>
      </div>
    </header>
  );
}
