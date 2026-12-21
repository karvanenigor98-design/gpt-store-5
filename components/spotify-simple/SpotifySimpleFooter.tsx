"use client";

import Link from "next/link";
import { ArrowRight, Headphones, Shield, Zap } from "lucide-react";

import { LandingAuthNavLink } from "@/components/landing/LandingAuthNavLink";
import { getPublicSiteOrigin } from "@/lib/app-url";

const TRUST = [
  { Icon: Shield, title: "Безопасные платежи", text: "Ваши данные под защитой." },
  { Icon: Zap, title: "Быстрое подключение", text: "Обычно 10–15 минут после оплаты." },
  { Icon: Headphones, title: "Поддержка 24/7", text: "Мы всегда на связи и поможем." },
] as const;

export function SpotifySimpleFooter() {
  const gptHref = getPublicSiteOrigin();

  return (
    <footer className="border-t border-black/[0.06] bg-white">
      <div className="bg-white px-4 py-8 md:px-6 md:py-10">
        <div className="mx-auto max-w-4xl">
          <div className="flex w-full flex-col items-start justify-between gap-5 rounded-2xl border-2 border-gray-200 bg-white p-5 text-left shadow-sm sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#10a37f]/40 bg-[#10a37f]/10">
                <img src="/icons/gpt/icon.svg" alt="" width={32} height={32} className="h-8 w-8" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#10a37f]">
                  Наши проекты
                </p>
                <h3 className="font-heading text-lg font-bold text-gray-900">ChatGPT Plus / Pro</h3>
                <p className="text-sm leading-relaxed text-gray-600">
                  ChatGPT Plus без иностранной карты: подключение в России, оплата в рублях и поддержка.
                </p>
              </div>
            </div>
            <a
              href={gptHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#10a37f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0d8a6a] sm:w-auto"
            >
              Перейти в GPT STORE
              <ArrowRight size={15} aria-hidden />
            </a>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-3 md:px-6">
        {TRUST.map(({ Icon, title, text }) => (
          <div key={title} className="flex gap-3">
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#1DB954]" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-gray-900">{title}</p>
              <p className="mt-0.5 text-sm text-gray-500">{text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-black/[0.06] px-4 py-5 md:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-sm text-gray-500 sm:flex-row">
          <p>© {new Date().getFullYear()} SPOTIFY STORE</p>
          <nav className="flex flex-wrap items-center justify-center gap-5">
            <LandingAuthNavLink
              siteSlug="subs-store"
              className="inline-flex items-center gap-1.5 hover:text-gray-800"
            />
            <Link href="/spotify/privacy" className="hover:text-gray-800">
              Конфиденциальность
            </Link>
            <Link href="/spotify/terms" className="hover:text-gray-800">
              Условия
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
