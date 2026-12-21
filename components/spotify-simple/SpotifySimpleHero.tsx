"use client";

import { ArrowRight, Check, Clock3, CreditCard, Shield, Star } from "lucide-react";

import { scrollToGptPlans } from "@/lib/landing/gpt-plan-search";

const LEFT_FEATURES = [
  "Подключение на ваш аккаунт",
  "Без сложной регистрации",
  "Чат с менеджером после заказа",
] as const;

const GUIDE_PLANS = [
  { name: "Индивидуальная", hint: "Один аккаунт" },
  { name: "Для двоих", hint: "Два профиля" },
  { name: "Семейная", hint: "До 5 человек" },
] as const;

const GUIDE_CHECKS = [
  "Для одного, пары или семьи",
  "Premium без рекламы и офлайн",
  "Понятная разница в сроке и цене",
] as const;

const TRUST = [
  { value: "10 000+", label: "подключений", Icon: Shield },
  { value: "4,9 из 5", label: "рейтинг клиентов", Icon: Star },
  { value: "Оплата РФ / СБП", label: "без зарубежной карты", Icon: CreditCard },
] as const;

function CheckDot() {
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1DB954]/15">
      <Check className="h-3 w-3 text-[#1DB954]" strokeWidth={3} aria-hidden />
    </span>
  );
}

function SpotifyMark() {
  return (
    <div className="relative h-24 w-24 shrink-0 sm:h-[6.5rem] sm:w-[6.5rem]">
      <div
        className="flex h-full w-full items-center justify-center rounded-[1.25rem] shadow-[0_14px_32px_rgba(29,185,84,0.24)]"
        style={{
          background: "linear-gradient(145deg, #4ae07a 0%, #1DB954 52%, #14843c 100%)",
        }}
      >
        <img src="/icons/spotify/icon.svg" alt="" width={56} height={56} className="h-14 w-14" />
      </div>
    </div>
  );
}

export function SpotifySimpleHero() {
  return (
    <section id="hero" className="relative overflow-hidden px-4 pb-4 pt-5 md:px-6 md:pb-5 md:pt-7">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -left-24 top-8 h-72 w-72 rounded-[3rem] bg-[#c9f3e3] opacity-80" />
        <div className="absolute right-[-4rem] top-[-2rem] h-80 w-[28rem] rotate-[-18deg] rounded-[4rem] bg-[#d7f6ea]" />
        <div className="absolute bottom-8 left-[38%] h-40 w-56 rotate-12 rounded-[2.5rem] bg-[#c3eedd]/80" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl">
        <div className="hero-split grid gap-4 md:grid-cols-2 md:auto-rows-fr md:gap-5">
          <article className="flex flex-col rounded-[1.75rem] bg-white p-6 shadow-[0_12px_40px_rgba(29,185,84,0.08)] md:p-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#15803d]">
                Быстрое подключение и простой выбор
              </p>
              <h1 className="font-heading mt-3 text-[1.75rem] font-bold leading-[1.22] tracking-tight text-gray-900 md:text-[2.15rem] lg:text-[2.4rem]">
                Выберите подходящий тариф для своих задач
              </h1>
            </div>
            <ul className="mt-5 space-y-3.5 text-[17px] leading-7 text-gray-700 md:mt-6 md:flex md:flex-1 md:flex-col md:justify-evenly md:space-y-0">
              {LEFT_FEATURES.map((item) => (
                <li key={item} className="flex items-center gap-3">
                  <CheckDot />
                  {item}
                </li>
              ))}
            </ul>
            <a
              href="#plans"
              onClick={(e) => {
                e.preventDefault();
                scrollToGptPlans();
              }}
              className="mt-5 inline-flex min-h-[3.25rem] w-auto shrink-0 self-start items-center justify-center gap-2 rounded-full bg-[#1DB954] px-8 text-base font-semibold text-white shadow-[0_10px_24px_rgba(29,185,84,0.28)] transition-colors hover:bg-[#17a349]"
            >
              Выбрать тариф
              <ArrowRight className="h-5 w-5" aria-hidden />
            </a>
          </article>

          <article className="flex flex-col rounded-[1.75rem] bg-white p-6 shadow-[0_12px_40px_rgba(29,185,84,0.08)] md:p-8">
            <h2 className="font-heading text-[1.45rem] font-bold leading-snug text-gray-900 md:text-[1.7rem]">
              Как выбрать подходящий вариант
            </h2>
            <div className="hero-guide mt-5 space-y-2">
              {GUIDE_PLANS.map((plan) => (
                <div
                  key={plan.name}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-[#f6fbf8] px-3.5 py-2.5"
                >
                  <p className="flex min-w-0 items-center gap-2 text-[15px] font-semibold leading-6 text-gray-900">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#1DB954]" aria-hidden />
                    {plan.name}
                  </p>
                  <p className="shrink-0 text-[13px] leading-5 text-gray-600">{plan.hint}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-center justify-between gap-4">
              <ul className="min-w-0 space-y-3 text-[15px] leading-6 text-gray-700">
                {GUIDE_CHECKS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckDot />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <SpotifyMark />
            </div>
            <div className="mt-5 flex items-center justify-between gap-4 rounded-[1.25rem] bg-[#f4faf7] px-4 py-3.5 md:mt-auto md:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white shadow-sm">
                  <Clock3 className="h-5 w-5 text-[#1DB954]" aria-hidden />
                </span>
                <div>
                  <p className="text-[13px] leading-5 text-gray-600">Среднее время подключения</p>
                  <p className="font-heading text-xl font-bold leading-7 text-gray-900 md:text-2xl">
                    10–15 минут
                  </p>
                </div>
              </div>
              <p className="hidden max-w-[8.5rem] shrink-0 text-right text-[13px] leading-5 text-gray-600 sm:block">
                Быстро и без лишних шагов
              </p>
            </div>
          </article>
        </div>

        <div className="hero-trust mt-4 flex flex-col gap-3 min-[880px]:flex-row">
          {TRUST.map(({ value, label, Icon }) => (
            <div
              key={value}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-[1.35rem] bg-white px-5 py-4 shadow-[0_8px_28px_rgba(29,185,84,0.06)]"
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1DB954]/10">
                <Icon className="h-5 w-5 text-[#1DB954]" strokeWidth={2.1} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="font-heading text-[17px] font-bold leading-6 text-gray-900">{value}</p>
                <p className="text-[13px] leading-5 text-gray-600">{label}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
