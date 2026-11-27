import Image from "next/image";
import Link from "next/link";

// Christmas promo banner. To remove it, delete this file, its export in
// ./index.ts, the <ChristmasBanner /> line in src/app/page.tsx, and the
// hasBannerAbove prop on <HeroSection /> in the same file (the hero then
// restores its own pt-20 header offset).
export function ChristmasBanner() {
  return (
    <div className="pt-20">
      <Link href="/shop?isCombo=true" className="block w-full">
        <Image
          src="/images/xmasbanner.jpg"
          alt="Christmas Promo on all hair products, 7th to 30th December 2026, free gifts with every purchase and combo deals"
          width={1280}
          height={186}
          priority
          sizes="100vw"
          className="w-full h-auto"
        />
      </Link>
    </div>
  );
}