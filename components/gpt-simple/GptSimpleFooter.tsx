"use client";

import Link from "next/link";
import { ArrowRight, Headphones, Shield, Zap } from "lucide-react";

import { LandingAuthNavLink } from "@/components/landing/LandingAuthNavLink";
import { getPublicSpotifySiteOrigin } from "@/lib/app-url";

const TRUST = [
  { Icon: Shield, title: "Безопасные платежи", text: "Ваши данные под защитой." },
  { Icon: Zap, title: "Быстрое подключение", text: "Обычно 5–15 минут после оплаты." },
  { Icon: Headphones, title: "Поддержка 24/7", text: "Мы всегда на связи и поможем." },
] as const;

export function GptSimpleFooter() {
  const spotifyHref = getPublicSpotifySiteOrigin();

  return (
    <footer className="border-t border-black/[0.06] bg-white">
      <div className="bg-[#0a0a0a] px-4 py-8 md:px-6 md:py-10">
        <div className="mx-auto max-w-4xl">
          <div
            className="flex w-full flex-col items-start justify-between gap-5 rounded-2xl p-5 text-left sm:flex-row sm:items-center sm:p-6"
            style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <div className="flex items-center gap-4">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl"
                style={{ background: "rgba(29,185,84,0.12)", border: "1px solid rgba(29,185,84,0.35)" }}
              >
                <img src="/icons/spotify/icon.svg" alt="" width={32} height={32} className="h-8 w-8" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-white/40">
                  Наши проекты
                </p>
                <h3 className="font-heading text-lg font-bold text-white">Spotify Premium</h3>
                <p className="text-sm text-white/50">
                  Spotify Premium без иностранной карты: подключение в России, оплата в рублях и поддержка.
                </p>
              </div>
            </div>
            <a
              href={spotifyHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1DB954] px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 sm:w-auto"
            >
              Перейти в SPOTIFY STORE
              <ArrowRight size={15} aria-hidden />
            </a>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-3 md:px-6">
        {TRUST.map(({ Icon, title, text }) => (
          <div key={title} className="flex gap-3">
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#10a37f]" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-gray-900">{title}</p>
              <p className="mt-0.5 text-sm text-gray-500">{text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-black/[0.06] px-4 py-5 md:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-sm text-gray-500 sm:flex-row">
          <p>© {new Date().getFullYear()} GPT STORE</p>
          <nav className="flex flex-wrap items-center justify-center gap-5">
            <LandingAuthNavLink
              siteSlug="gpt-store"
              className="inline-flex items-center gap-1.5 hover:text-gray-800"
            />
            <Link href="/privacy" className="hover:text-gray-800">
              Конфиденциальность
            </Link>
            <Link href="/terms" className="hover:text-gray-800">
              Условия
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
