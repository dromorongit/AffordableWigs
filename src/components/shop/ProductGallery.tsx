"use client";

import { useState } from "react";
import Image from "next/image";

interface ProductGalleryProps {
  mainImage: string;
  images?: string[];
  productName: string;
}

export function ProductGallery({ mainImage, images = [], productName }: ProductGalleryProps) {
  const [selectedImage, setSelectedImage] = useState(mainImage);
  const [imageError, setImageError] = useState<string | null>(null);

  const allImages = [mainImage, ...images].filter(Boolean);

  // Handle image load error
  const handleImageError = (imageUrl: string) => {
    setImageError(imageUrl);
  };

  // Check if an image has failed
  const hasImageFailed = (imageUrl: string) => imageError === imageUrl;

  if (allImages.length === 1) {
    return (
      <div className="relative aspect-[3/4] bg-gradient-to-br from-background-sand to-background-ivory rounded-premium overflow-hidden">
        {mainImage && !hasImageFailed(mainImage) ? (
          <Image
            src={mainImage}
            alt={productName}
            fill
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
            priority
            onError={() => handleImageError(mainImage)}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <svg className="w-24 h-24 text-neutral-nude" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/>
            </svg>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Main Image */}
      <div className="relative aspect-[3/4] bg-gradient-to-br from-background-sand to-background-ivory rounded-premium overflow-hidden">
        {selectedImage && !hasImageFailed(selectedImage) ? (
          <Image
            src={selectedImage}
            alt={productName}
            fill
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
            priority
            onError={() => handleImageError(selectedImage)}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <svg className="w-24 h-24 text-neutral-nude" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/>
            </svg>
          </div>
        )}
      </div>

      {/* Thumbnail Gallery */}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {allImages.map((image, index) => (
          <button
            key={index}
            onClick={() => setSelectedImage(image)}
            className={`relative flex-shrink-0 w-20 h-24 rounded-premium-sm overflow-hidden transition-all duration-200 ${
              selectedImage === image
                ? "ring-2 ring-primary"
                : "opacity-70 hover:opacity-100"
            }`}
          >
            {image && !hasImageFailed(image) ? (
              <Image
                src={image}
                alt={`${productName} - Image ${index + 1}`}
                fill
                sizes="80px"
                className="object-cover"
                onError={() => handleImageError(image)}
              />
            ) : (
              <div className="w-full h-full bg-background-sand flex items-center justify-center">
                <svg className="w-8 h-8 text-neutral-nude" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/>
                </svg>
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

export default ProductGallery;
