"use client";

import { useCallback } from "react";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import { CartItemProduct } from "@/types/cart";

export function useAddToCart() {
  const { addToCart: addItem } = useCart();
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const addToCart = useCallback(
    (
      product: CartItemProduct,
      quantity: number = 1,
      stylingType: string = "none",
      stylingName: string = "No Styling",
      stylingPrice: number = 0,
      stylingInstructions: string = ""
    ) => {
      if (isLoading) return;

      addItem(product, quantity, stylingType, stylingName, stylingPrice, stylingInstructions);

      if (!isAuthenticated) {
        router.push("/account/register?callback=/cart");
      }
    },
    [addItem, isAuthenticated, isLoading, router]
  );

  return { addToCart, isLoading, isAuthenticated };
}
