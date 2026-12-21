import { LazyChatWidget } from "@/components/chat/LazyChatWidget";
import { SpotifyLandingProvider } from "@/components/spotify/SpotifyLandingProvider";
import { SpotifyStoreConfigAutoRefresh } from "@/components/spotify/SpotifyStoreConfigAutoRefresh";
import { SpotifySimpleFaqReviews } from "@/components/spotify-simple/SpotifySimpleFaqReviews";
import { SpotifySimpleFooter } from "@/components/spotify-simple/SpotifySimpleFooter";
import { SpotifySimpleHero } from "@/components/spotify-simple/SpotifySimpleHero";
import { SpotifySimpleHowItWorks } from "@/components/spotify-simple/SpotifySimpleHowItWorks";
import { SpotifySimpleNav } from "@/components/spotify-simple/SpotifySimpleNav";
import { SpotifySimplePlans } from "@/components/spotify-simple/SpotifySimplePlans";
import { SpotifySimpleStickyCta } from "@/components/spotify-simple/SpotifySimpleStickyCta";
import { getPublicSiteOrigin } from "@/lib/app-url";
import { buildSpotifyJsonLd } from "@/lib/landing/get-spotify-landing-payload";
import { getStaticSpotifyLandingPayload } from "@/lib/landing/spotify-landing-static-payload";
import { getSpotifyPublicReviews } from "@/lib/reviews/spotifyPublicReviews";

const APP_URL = getPublicSiteOrigin();
const SPOTIFY_URL = `${APP_URL}/spotify`;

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
        <div id="spotify-landing" className="relative min-h-screen bg-[#e9f8f2] text-gray-900">
          <SpotifySimpleNav />
          <main className="relative z-[1] overflow-x-hidden pb-20 pt-14 md:pb-8">
            <SpotifySimpleHero />
            <SpotifySimplePlans initialPlans={payload.plans} />
            <SpotifySimpleHowItWorks />
            <SpotifySimpleFaqReviews reviews={payload.reviews} />
          </main>
          <SpotifySimpleFooter />
          <SpotifySimpleStickyCta />
          <LazyChatWidget siteSlug="subs-store" />
        </div>
      </SpotifyLandingProvider>
    </>
  );
}
