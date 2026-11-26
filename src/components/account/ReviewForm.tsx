"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useToast } from "@/components/ui";
import { Button } from "@/components/ui";
import { StarRatingInput } from "@/components/ui/StarRatingInput";
import { FiCheck, FiAlertCircle } from "react-icons/fi";

interface ReviewProductInfo {
  name: string;
  image?: string;
  slug?: string;
}

interface ExistingReview {
  id: string;
  rating: number;
  title: string;
  comment: string;
}

interface ReviewFormProps {
  product: ReviewProductInfo;
  orderId: string;
  productId: string;
  existingReview?: ExistingReview;
  onSuccess?: () => void;
  onCancel?: () => void;
}

const SUBMIT_ENDPOINT = "/api/reviews";

function friendlyErrorMessage(status: number | null, message: string): string {
  if (status === 403) {
    return "You are not allowed to submit or edit this review.";
  }
  if (status === 409) {
    return "You have already submitted a review for this product in this order.";
  }
  if (status === 503) {
    return "Reviews are temporarily unavailable. Please try again later.";
  }
  return message || "Something went wrong. Please try again.";
}

export default function ReviewForm({
  product,
  orderId,
  productId,
  existingReview,
  onSuccess,
  onCancel,
}: ReviewFormProps) {
  const { showToast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [rating, setRating] = useState<number>(existingReview?.rating ?? 0);
  const [title, setTitle] = useState<string>(existingReview?.title ?? "");
  const [comment, setComment] = useState<string>(existingReview?.comment ?? "");

  const isEdit = Boolean(existingReview);

  useEffect(() => {
    if (!existingReview) return;
    setRating(existingReview.rating);
    setTitle(existingReview.title ?? "");
    setComment(existingReview.comment ?? "");
  }, [existingReview]);

  const validate = (): string | null => {
    if (!rating || rating < 1 || rating > 5) {
      return "Please select a rating between 1 and 5 stars.";
    }
    if (title.length > 100) {
      return "Title cannot exceed 100 characters.";
    }
    if (!comment || comment.trim().length < 10) {
      return "Comment must be at least 10 characters.";
    }
    if (comment.trim().length > 1000) {
      return "Comment cannot exceed 1000 characters.";
    }
    return null;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const validationError = validate();
    if (validationError) {
      setSubmitError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const reviewId = existingReview?.id;
      const isEditMode = Boolean(reviewId);
      const url = isEditMode && reviewId ? `/api/reviews/${reviewId}` : SUBMIT_ENDPOINT;
      const method = isEditMode ? "PUT" : "POST";
      const body: Record<string, unknown> = {
        rating,
        title: title.trim(),
        comment: comment.trim(),
      };
      if (!isEditMode) {
        body.orderId = orderId;
        body.productId = productId;
      }

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setSubmitError(
          friendlyErrorMessage(
            response.status,
            data.message || "Failed to save your review"
          )
        );
        return;
      }

      setSubmitted(true);
      setIsSubmitting(false);
      onSuccess?.();
    } catch (error) {
      setIsSubmitting(false);
      setSubmitError(
        "Unable to connect to the server. Please check your connection and try again."
      );
      showToast("error", "Review could not be submitted right now.");
    }
  };

  if (submitted) {
    return (
      <div className="bg-background rounded-premium border border-neutral-light p-6 text-center">
        <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
          <FiCheck className="w-6 h-6 text-green-600" />
        </div>
        <h3 className="font-heading text-lg text-text-primary mb-2">
          Thanks!
        </h3>
        <p className="text-text-light">
          Your review has been submitted and will appear once approved by our
          team.
        </p>
        {onCancel ? (
          <Button
            variant="outline"
            onClick={onCancel}
            className="mt-5"
          >
            Back to my reviews
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-heading text-lg text-text-primary">
          {isEdit ? "Edit your review" : "Write a review"}
        </h3>
        {onCancel && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onCancel}
            className="text-text-light"
          >
            Cancel
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-light">
          How would you rate {product.name}?
        </p>
        <StarRatingInput
          value={rating}
          onChange={setRating}
          disabled={isSubmitting}
          size="lg"
          ariaLabel="Review rating"
        />
        {submitError && rating === 0 && (
          <p className="text-sm text-red-600 flex items-center gap-1">
            <FiAlertCircle className="w-4 h-4" />
            Please select a rating.
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-text-primary mb-1">
          Review title (optional)
        </label>
        <input
          type="text"
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isSubmitting}
          className="w-full px-4 py-2.5 border border-neutral-light rounded-premium text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:bg-neutral-light disabled:cursor-not-allowed"
          placeholder="Give your review a title"
        />
        {title.length > 100 && (
          <p className="text-sm text-red-600">
            Title cannot exceed 100 characters ({title.length}/100)
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-text-primary mb-1">
          Your review
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          disabled={isSubmitting}
          minLength={10}
          maxLength={1000}
          rows={5}
          className="w-full px-4 py-2.5 border border-neutral-light rounded-premium text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:bg-neutral-light disabled:cursor-not-allowed"
          placeholder="Share your experience with this product..."
        />
        <div className="flex justify-between mt-1">
          <span className="text-xs text-text-muted">
            {comment.trim().length}/1000 characters
          </span>
          {comment.trim().length > 0 && comment.trim().length < 10 && (
            <span className="text-xs text-red-600">
              Need at least 10 characters
            </span>
          )}
        </div>
      </div>

      {submitError && (
        <div className="rounded-premium border border-red-200 bg-red-50 p-4 flex items-start gap-3">
          <FiAlertCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
          <p className="text-sm text-red-800">{submitError}</p>
        </div>
      )}

      <div className="pt-4 flex items-center gap-3">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="flex-1"
        >
          {isSubmitting
            ? "Submitting..."
            : isEdit
              ? "Save changes"
              : "Submit review"}
        </Button>
      </div>
    </form>
  );
}