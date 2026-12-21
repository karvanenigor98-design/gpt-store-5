import { ShieldCheck } from "lucide-react";

import { SubsCheckoutBrandLink } from "@/components/spotify/SubsCheckoutBrandLink";

const ACCENT = "#1DB954";

export default function SpotifyCheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[200] flex min-h-[100dvh] w-full flex-col overflow-y-auto bg-[#f7f7f5] text-gray-900">
      <header className="relative z-20 flex h-14 w-full shrink-0 items-center justify-between border-b border-black/[0.08] bg-white/80 px-4 backdrop-blur-md md:px-8 lg:px-12">
        <SubsCheckoutBrandLink />
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <ShieldCheck size={14} style={{ color: ACCENT }} />
          Безопасная оплата
        </div>
      </header>

      <main className="relative z-10 flex w-full flex-1 flex-col px-4 py-8 md:px-8 md:py-10 lg:px-12 lg:py-12">
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col">{children}</div>
      </main>
    </div>
  );
}
