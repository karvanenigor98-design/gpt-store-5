"use client";

import { useEffect, useRef, useState } from "react";
import { Crown, Smartphone, Star, Users } from "lucide-react";

import { ConnectCheckoutButton } from "@/components/checkout/ConnectCheckoutButton";
import {
  SPOTIFY_PLANS,
  SPOTIFY_TABS,
  type SpotifyPlan,
  type SpotifyTabId,
} from "@/lib/content/spotify";
import { applyHeroPromoDisplayToSpotifyPlans } from "@/lib/landing/hero-promo-landing-discount";
import { cn } from "@/lib/utils";

function formatRub(price: number): string {
  const n = Number(price);
  if (!Number.isFinite(n)) return "—";
  return `${n.toLocaleString("ru")} ₽`;
}

function displayOriginal(plan: SpotifyPlan): number | undefined {
  const original = plan.originalPrice ?? plan.oldPrice;
  if (typeof original === "number" && original > plan.price) return original;
  return undefined;
}

function PlanPrice({ plan }: { plan: SpotifyPlan }) {
  const original = displayOriginal(plan);
  return (
    <div className="mt-3">
      {original ? (
        <p className="text-xs font-semibold text-gray-400 line-through">{formatRub(original)}</p>
      ) : null}
      <p className="font-heading text-2xl font-bold text-[#1DB954]">{formatRub(plan.price)}</p>
      {plan.landingDiscountName ? (
        <p className="mt-0.5 text-[11px] font-medium text-[#15803d]">{plan.landingDiscountName}</p>
      ) : null}
      {plan.monthlyPrice ? (
        <p className="mt-0.5 text-[13px] text-gray-500">≈ {plan.monthlyPrice.toLocaleString("ru")} ₽/мес</p>
      ) : null}
    </div>
  );
}

function ConnectBtn({ plan }: { plan: SpotifyPlan }) {
  return (
    <ConnectCheckoutButton
      siteSlug="subs-store"
      planId={plan.id}
      planName={plan.name}
      trackSource="landing_simple_plans"
      className="mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#1DB954] px-3 text-[15px] font-semibold text-white shadow-[0_4px_16px_rgba(29,185,84,0.28)] transition-opacity hover:opacity-90"
    >
      {plan.ctaText || `Подключить за ${formatRub(plan.price)}`}
    </ConnectCheckoutButton>
  );
}

function findById(plans: SpotifyPlan[], id: string): SpotifyPlan | undefined {
  return plans.find((p) => p.id === id);
}

const TAB_IDS: Record<SpotifyTabId, { m1: string; m3: string; m6: string; m12: string }> = {
  individual: {
    m1: "spotify-ind-1m",
    m3: "spotify-ind-3m",
    m6: "spotify-ind-6m",
    m12: "spotify-ind-12m",
  },
  duo: {
    m1: "spotify-duo-1m",
    m3: "spotify-duo-3m",
    m6: "spotify-duo-6m",
    m12: "spotify-duo-12m",
  },
  family: {
    m1: "spotify-family-1m",
    m3: "spotify-family-3m",
    m6: "spotify-family-6m",
    m12: "spotify-family-12m",
  },
};

export function SpotifySimplePlans({ initialPlans }: { initialPlans: SpotifyPlan[] }) {
  const [tab, setTab] = useState<SpotifyTabId>("individual");
  const [runtimePlans, setRuntimePlans] = useState<SpotifyPlan[]>(() =>
    applyHeroPromoDisplayToSpotifyPlans(initialPlans.length ? initialPlans : SPOTIFY_PLANS),
  );
  const lastHash = useRef(JSON.stringify(runtimePlans));

  useEffect(() => {
    const next = applyHeroPromoDisplayToSpotifyPlans(initialPlans.length ? initialPlans : SPOTIFY_PLANS);
    setRuntimePlans(next);
    lastHash.current = JSON.stringify(next);
  }, [initialPlans]);

  useEffect(() => {
    let cancelled = false;
    async function syncPlans() {
      try {
        const res = await fetch("/api/public/subs-store-config", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!res.ok) return;
        const json = (await res.json()) as { plans?: SpotifyPlan[] };
        const next = applyHeroPromoDisplayToSpotifyPlans(json.plans ?? []);
        if (!next.length) return;
        const hash = JSON.stringify(next);
        if (!cancelled && hash !== lastHash.current) {
          lastHash.current = hash;
          setRuntimePlans(next);
        }
      } catch {
        /* keep current */
      }
    }
    void syncPlans();
    const t = window.setInterval(() => void syncPlans(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, []);

  const ids = TAB_IDS[tab];
  const m1 = findById(runtimePlans, ids.m1);
  const m3 = findById(runtimePlans, ids.m3);
  const m6 = findById(runtimePlans, ids.m6);
  const m12 = findById(runtimePlans, ids.m12);
  const neu = tab === "individual" ? findById(runtimePlans, "spotify-new-account") : undefined;

  return (
    <section id="plans" className="scroll-mt-16 px-4 pb-6 pt-8 md:px-6 md:pb-10 md:pt-12">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 text-center">
          <h2 className="font-heading text-3xl font-bold text-gray-900 md:text-4xl">Тарифы</h2>
          <p className="mt-2 text-base leading-6 text-gray-600">Выберите вариант под свои задачи</p>
        </div>

        <div className="mb-6 flex flex-wrap justify-center gap-2">
          {SPOTIFY_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                tab === item.id
                  ? "bg-[#1DB954] text-white"
                  : "bg-white text-gray-600 shadow-sm hover:bg-gray-50",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="plans-grid grid items-stretch gap-3 md:grid-cols-3 md:gap-4">
          {m1 ? (
            <article className="flex h-full flex-col rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
              <Smartphone className="h-8 w-8 text-[#1DB954]" strokeWidth={2} aria-hidden />
              <h2 className="font-heading mt-2 text-xl font-bold text-gray-900">1 месяц</h2>
              <p className="mt-1 text-[15px] leading-6 text-gray-600">{m1.description}</p>
              <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-gray-600">
                {m1.features.slice(0, 3).map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
              <PlanPrice plan={m1} />
              <div className="mt-auto pt-3">
                <ConnectBtn plan={m1} />
              </div>
            </article>
          ) : null}

          {m3 ? (
            <article className="relative flex h-full flex-col rounded-2xl border-2 border-[#1DB954] bg-white p-5 shadow-md">
              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-[#b8f05c] px-3 py-1 text-[12px] font-semibold text-[#1f3d12]">
                Самый популярный
              </span>
              <Star className="mt-1 h-8 w-8 rounded-md bg-[#1DB954] p-1.5 text-white" strokeWidth={2} aria-hidden />
              <h2 className="font-heading mt-2 text-xl font-bold text-gray-900">3 месяца</h2>
              <p className="mt-1 text-[15px] leading-6 text-gray-600">{m3.description}</p>
              <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-gray-600">
                {m3.features.slice(0, 3).map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
              {m3.savingsText ? (
                <p className="mt-2 text-[12px] font-semibold text-[#15803d]">{m3.savingsText}</p>
              ) : null}
              <PlanPrice plan={m3} />
              <div className="mt-auto pt-3">
                <ConnectBtn plan={m3} />
              </div>
            </article>
          ) : null}

          {m12 ? (
            <article className="flex h-full flex-col rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
              <Crown className="h-8 w-8 text-[#1DB954]" strokeWidth={2} aria-hidden />
              <h2 className="font-heading mt-2 text-xl font-bold text-gray-900">12 месяцев</h2>
              <p className="mt-1 text-[15px] leading-6 text-gray-600">{m12.description}</p>
              <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-gray-600">
                {m12.features.slice(0, 3).map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
              {m12.savingsText ? (
                <p className="mt-2 text-[12px] font-semibold text-[#15803d]">{m12.savingsText}</p>
              ) : null}
              <PlanPrice plan={m12} />
              <div className="mt-auto pt-3">
                <ConnectBtn plan={m12} />
              </div>
            </article>
          ) : null}
        </div>

        {m6 || neu ? (
          <div className="mt-3 grid items-stretch gap-3 md:grid-cols-2 md:gap-4">
            {m6 ? (
              <article className="flex h-full flex-col rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
                <Users className="h-8 w-8 text-[#1DB954]" strokeWidth={2} aria-hidden />
                <h2 className="font-heading mt-2 text-xl font-bold text-gray-900">6 месяцев</h2>
                <p className="mt-1 text-[15px] leading-6 text-gray-600">{m6.description}</p>
                <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-gray-600">
                  {m6.features.slice(0, 3).map((f) => (
                    <li key={f}>• {f}</li>
                  ))}
                </ul>
                <PlanPrice plan={m6} />
                <div className="mt-auto pt-3">
                  <ConnectBtn plan={m6} />
                </div>
              </article>
            ) : null}
            {neu ? (
              <article className="flex h-full flex-col rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
                <Star className="h-8 w-8 text-[#1DB954]" strokeWidth={2} aria-hidden />
                <h2 className="font-heading mt-2 text-xl font-bold text-gray-900">Новый аккаунт</h2>
                <p className="mt-1 text-[15px] leading-6 text-gray-600">{neu.description}</p>
                <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-gray-600">
                  {neu.features.slice(0, 3).map((f) => (
                    <li key={f}>• {f}</li>
                  ))}
                </ul>
                <PlanPrice plan={neu} />
                <div className="mt-auto pt-3">
                  <ConnectBtn plan={neu} />
                </div>
              </article>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
