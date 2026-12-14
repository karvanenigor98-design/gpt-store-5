import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GptFunnelSuccessGoal } from "@/components/analytics/GptFunnelSuccessGoal";
import { SpotifyFunnelSuccessGoal } from "@/components/analytics/SpotifyFunnelSuccessGoal";
import { CheckoutAfterPaymentRedirect } from "@/components/checkout/CheckoutAfterPaymentRedirect";
import { CheckoutSuccessOrderRedirect } from "@/components/checkout/CheckoutSuccessOrderRedirect";
import { getServerSiteOriginBySlug } from "@/lib/app-url";
import { reconcileUnpaidOrderPayment } from "@/lib/payments/reconcile-unpaid-order";
import { resolveCheckoutSuccessContext } from "@/lib/payments/resolve-success-order-id";
import { isSpotifyStoreHostname } from "@/lib/site-url";

export const metadata: Metadata = { title: "Оплата получена" };
export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CheckoutSuccessPage({ searchParams }: Props) {
  const params = await searchParams;
  const { orderId, siteSlug } = await resolveCheckoutSuccessContext(params);

  if (orderId && siteSlug === "subs-store") {
    const headerList = await headers();
    const host = (headerList.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      headerList.get("host") ||
      "")
      .split(":")[0];
    if (!isSpotifyStoreHostname(host)) {
      const origin = getServerSiteOriginBySlug("subs-store").replace(/\/$/, "");
      redirect(`${origin}/checkout/success?site=subs-store&order=${encodeURIComponent(orderId)}`);
    }
  }

  if (!orderId) {
    return (
      <>
        <GptFunnelSuccessGoal siteSlug={siteSlug} />
        <SpotifyFunnelSuccessGoal siteSlug={siteSlug} />
        <Suspense
          fallback={
            <div className="text-center text-sm text-gray-500">Переходим в кабинет…</div>
          }
        >
          <CheckoutSuccessOrderRedirect />
        </Suspense>
      </>
    );
  }

  await reconcileUnpaidOrderPayment({ siteSlug, orderId }).catch(() => undefined);

  return (
      <>
      <GptFunnelSuccessGoal siteSlug={siteSlug} orderId={orderId} />
      <SpotifyFunnelSuccessGoal siteSlug={siteSlug} orderId={orderId} />
      <Suspense fallback={<div className="text-center text-sm text-gray-500">Подтверждаем оплату…</div>}>
        <CheckoutAfterPaymentRedirect orderId={orderId} siteSlug={siteSlug} />
      </Suspense>
    </>
  );
}
