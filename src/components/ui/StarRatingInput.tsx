"use client";

import { useState } from "react";
import { FiStar } from "react-icons/fi";

interface StarRatingInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  ariaLabel?: string;
}

const STAR_SIZES: Record<string, string> = {
  sm: "w-6 h-6",
  md: "w-8 h-8",
  lg: "w-10 h-10",
};

export function StarRatingInput({
  value = 0,
  onChange,
  disabled = false,
  size = "lg",
  className = "",
  ariaLabel = "Rating",
}: StarRatingInputProps) {
  const starSize = STAR_SIZES[size] ?? STAR_SIZES.md;
  const [hoverValue, setHoverValue] = useState<number>(0);
  const effectiveValue = hoverValue || value;

  const stars = [1, 2, 3, 4, 5];

  const handleKeyDown = (event: React.KeyboardEvent, star: number) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = event.key === "ArrowRight" ? star + 1 : star - 1;
      const target = Math.max(1, Math.min(5, next));
      const element = event.currentTarget as HTMLElement;
      const group = element.parentElement;
      const nextButton = group?.querySelector(
        `[data-star="${target}"]`
      ) as HTMLElement | null;
      nextButton?.focus();
      onChange(target);
    }
  };

  return (
    <div
      className={`flex items-center gap-2 ${className}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {stars.map((star) => (
        <button
          key={star}
          data-star={String(star)}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} star${star > 1 ? "s" : ""}`}
          tabIndex={value === star ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(star)}
          onMouseEnter={() => setHoverValue(star)}
          onMouseLeave={() => setHoverValue(0)}
          onKeyDown={(e) => handleKeyDown(e, star)}
          className={
            "relative flex-shrink-0 transition-all duration-150 rounded-full " +
            (disabled
              ? `text-neutral-light ${starSize}`
              : effectiveValue >= star
                ? `text-amber-500 ${starSize} hover:scale-110 active:scale-95`
                : `text-neutral-taupe ${starSize} hover:text-amber-300 hover:scale-110`)
          }
        >
          <FiStar className="w-full h-full fill-current" />
        </button>
      ))}
    </div>
  );
}
