import Link from "next/link";
import { cookies } from "next/headers";
import { Container } from "@/components/ui";
import { StarRating } from "@/components/ui/StarRating";
import { FiCheck } from "react-icons/fi";

interface CustomerReview {
  id: string;
  rating: number;
  title: string;
  comment: string;
  reviewer: string;
  createdAt: Date;
  verifiedPurchase: true;
}

interface CustomerReviewsSectionProps {
  productId: string;
  productName: string;
  stats: { average: number; count: number };
  breakdown: { star: number; count: number }[];
  reviews: CustomerReview[];
}

function formatReviewDate(date: Date): string {
  return new Date(date).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function CustomerReviewsSection({
  productName,
  stats,
  breakdown,
  reviews,
}: CustomerReviewsSectionProps) {
  const token = cookies().get("customer_token")?.value;
  const writeReviewHref = token
    ? "/account/reviews"
    : "/account/login?callback=" + encodeURIComponent("/account/reviews");
  const total = stats.count;

  if (total === 0) {
    return (
      <section className="pt-12">
        <Container>
          <h2 className="font-heading text-xl text-text-primary mb-2">
            Customer Reviews
          </h2>
          <p className="text-text-light">No reviews yet</p>
          <p className="mt-4 text-sm text-text-light">
            Bought <span className="font-medium">{productName}</span>? Write a
            review from your account &gt;{" "}
            <Link
              href={writeReviewHref}
              className="text-primary hover:underline font-medium"
            >
              Write a review
            </Link>
          </p>
        </Container>
      </section>
    );
  }

  return (
    <section className="pt-12 border-t border-neutral-light">
      <Container>
        <h2 className="font-heading text-xl text-text-primary mb-6">
          Customer Reviews
        </h2>

        {/* Rating summary */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <StarRating rating={stats.average} count={total} size="md" showCount />
            <span className="text-sm text-text-muted">
              ({total} {total === 1 ? "review" : "reviews"})
            </span>
          </div>
          <div className="space-y-3 w-64">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = breakdown.find((b) => b.star === star)?.count || 0;
              const percent = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <div key={star} className="flex items-center gap-3">
                  <span className="text-xs w-4 text-right text-neutral-taupe">
                    {star}
                  </span>
                  <div className="flex-1 bg-neutral-light rounded-full h-2">
                    <div
                      className="bg-amber-400 h-2 rounded-full"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="text-xs w-10 text-right text-neutral-taupe">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Approved reviews */}
        <div className="space-y-6">
          {reviews.map((review) => (
            <div key={review.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-text-primary">
                  {review.reviewer}
                </span>
                <span className="inline-flex items-center gap-1 text-xs bg-primary-50 text-primary px-2 py-0.5 rounded-full font-medium">
                  <FiCheck className="w-3 h-3" />
                  Verified purchase
                </span>
              </div>
              <div className="flex items-center gap-1">
                <StarRating rating={review.rating} size="sm" />
              </div>
              {review.title && (
                <p className="text-sm font-medium text-text-primary">
                  {review.title}
                </p>
              )}
              <p className="text-sm text-text-light">{review.comment}</p>
              <p className="text-xs text-text-muted">
                {formatReviewDate(review.createdAt)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-8 pt-6 border-t border-neutral-light">
          <p className="text-sm text-text-light">
            Bought <span className="font-medium">{productName}</span>? Write a
            review from your account &gt;{" "}
            <Link
              href={writeReviewHref}
              className="text-primary hover:underline font-medium"
            >
              Write a review
            </Link>
          </p>
        </div>
      </Container>
    </section>
  );
}
