import { Header, Footer } from "@/components/layout";
import {
  HeroSection,
  CategoriesSection,
  FeaturedProductsSection,
  BestSellerProductsSection,
  NewArrivalProductsSection,
  WhyChooseUsSection,
  TestimonialsPreviewSection,
  ServicesSection,
  CTASection,
  ChristmasBanner,
  PromoVideoModal,
} from "@/components/sections";

export default function HomePage() {
  return (
    <>
      <Header />
      <main className="pt-20">
        <ChristmasBanner />
        <HeroSection />
        <CategoriesSection />
        <FeaturedProductsSection />
        <BestSellerProductsSection />
        <NewArrivalProductsSection />
        <WhyChooseUsSection />
        <TestimonialsPreviewSection />
        <ServicesSection />
        <CTASection />
      </main>
      <Footer />
      <PromoVideoModal />
    </>
  );
}
