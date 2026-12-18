import { getPublicSiteOrigin } from "@/lib/app-url";
import { buildSpotifyJsonLd } from "@/lib/landing/get-spotify-landing-payload";
import { getStaticSpotifyLandingPayload } from "@/lib/landing/spotify-landing-static-payload";
import { getSpotifyPublicReviews } from "@/lib/reviews/spotifyPublicReviews";
import { SpotifyNav } from "@/components/spotify/SpotifyNav";
import { SpotifyHero } from "@/components/spotify/SpotifyHero";
import { SpotifyTicker } from "@/components/spotify/SpotifyTicker";
import { SpotifyHowItWorks } from "@/components/spotify/SpotifyHowItWorks";
import { SpotifySafety } from "@/components/spotify/SpotifySafety";
import { SpotifyRussia } from "@/components/spotify/SpotifyRussia";
import { SpotifyWhySection } from "@/components/spotify/SpotifyWhySection";
import { SpotifyReviews } from "@/components/spotify/SpotifyReviews";
import { SpotifyCompare } from "@/components/spotify/SpotifyCompare";
import { SpotifyPricing } from "@/components/spotify/SpotifyPricing";
import { SpotifyGuarantee } from "@/components/spotify/SpotifyGuarantee";
import { SpotifyFaq } from "@/components/spotify/SpotifyFaq";
import { SpotifyFinalCta } from "@/components/spotify/SpotifyFinalCta";
import { SpotifyGptCrossSell } from "@/components/spotify/SpotifyGptCrossSell";
import { SpotifyFooter } from "@/components/spotify/SpotifyFooter";
import { SpotifyLandingProvider } from "@/components/spotify/SpotifyLandingProvider";
import { SpotifyStoreConfigAutoRefresh } from "@/components/spotify/SpotifyStoreConfigAutoRefresh";
import { AnimateSection } from "@/components/ui/AnimateSection";
import { LazyChatWidget } from "@/components/chat/LazyChatWidget";
import { LandingStickyMobileCta } from "@/components/landing/LandingStickyMobileCta";

const APP_URL = getPublicSiteOrigin();
const SPOTIFY_URL = `${APP_URL}/spotify`;

/** ISR: new published reviews appear without full redeploy. */
export const revalidate = 120;

export default async function SpotifyPage() {
  const payload = getStaticSpotifyLandingPayload();
  try {
    const reviews = await Promise.race([
      getSpotifyPublicReviews(48),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (reviews?.length) payload.reviews = reviews;
  } catch {
    /* keep empty → honest empty state */
  }

  const jsonLd = buildSpotifyJsonLd(payload, SPOTIFY_URL);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        suppressHydrationWarning
      />
      <SpotifyLandingProvider payload={payload}>
        <SpotifyStoreConfigAutoRefresh />
        <div
          id="spotify-landing"
          className="relative min-h-screen"
          style={{ background: "#0a0a0a", color: "#ffffff" }}
        >
          <SpotifyNav />
          <main className="overflow-x-hidden pb-20 pt-14 md:pb-0">
            <div className="relative z-[1] flex min-h-[calc(100svh-3.5rem)] flex-col">
              <SpotifyHero />
              <SpotifyTicker />
            </div>
            <AnimateSection delay={0.05}>
              <SpotifyPricing />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyCompare />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyHowItWorks />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifySafety />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyGuarantee />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyRussia />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyWhySection />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyReviews />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyFaq />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyGptCrossSell />
            </AnimateSection>
            <AnimateSection delay={0.05}>
              <SpotifyFinalCta />
            </AnimateSection>
          </main>
          <SpotifyFooter />
          <LandingStickyMobileCta
            site="subs-store"
            label={payload.hero.primaryCta}
            accentColor="#1DB954"
            accentHover="#17a349"
            variant="dark"
          />
          <LazyChatWidget siteSlug="subs-store" />
        </div>
      </SpotifyLandingProvider>
    </>
  );
}
