import Image from "next/image";
import Link from "next/link";

// Christmas promo banner. To remove it, delete this file, its export in
// ./index.ts and the <ChristmasBanner /> line in src/app/page.tsx.
// <main> keeps its own pt-20, so the hero still clears the fixed header.
export function ChristmasBanner() {
  return (
    <div className="sticky top-20 z-40 w-full bg-background">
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