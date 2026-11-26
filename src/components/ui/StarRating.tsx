import { FiStar } from "react-icons/fi";

interface StarRatingProps {
  rating: number;
  count?: number;
  size?: "sm" | "md" | "lg";
  showCount?: boolean;
  className?: string;
  emptyLabel?: string;
}

const STAR_SIZES: Record<string, string> = {
  sm: "w-4 h-4",
  md: "w-5 h-5",
  lg: "w-6 h-6",
};

/**
 * Read-only star rating display. Supports fractional averages using
 * full / half / empty stars. Never interactive.
 */
export function StarRating({
  rating = 0,
  count,
  size = "sm",
  showCount = true,
  className = "",
  emptyLabel,
}: StarRatingProps) {
  const starSize = STAR_SIZES[size] ?? STAR_SIZES.sm;

  if (count === 0) {
    if (!emptyLabel) return null;
    return (
      <p className={`text-xs ${className} text-text-muted`}>{emptyLabel}</p>
    );
  }

  const fullStars = Math.floor(rating);
  const hasHalf = (rating % 1) >= 0.5;

  const stars: JSX.Element[] = [];
  for (let i = 0; i < 5; i++) {
    if (i < fullStars) {
      stars.push(<FiStar key={i} className={`text-amber-400 ${starSize}`} />);
    } else if (i === fullStars && hasHalf) {
      stars.push(
        <span key={i} className="relative flex items-center w-5">
          <FiStar className={`text-amber-400 ${starSize}`} />
          <span className="absolute inset-0 w-1/2 overflow-hidden">
            <FiStar className={`text-amber-400 ${starSize}`} />
          </span>
        </span>
      );
    } else {
      stars.push(<FiStar key={i} className={`text-neutral-taupe ${starSize}`} />);
    }
  }

  return (
    <div className={`flex items-center gap-1 ${className}`} aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {stars}
      {showCount && count && (
        <span className="text-sm font-medium text-text-primary">
          {rating.toFixed(1)} ({count})
        </span>
      )}
    </div>
  );
}

export default StarRating;
