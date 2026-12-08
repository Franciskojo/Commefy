"use client";

import { useEffect } from "react";
import { useCart } from "@/components/storefront/CartContext";

export function ClearCartOnPaid({ isPaid }: { isPaid: boolean }) {
  const { clearCart } = useCart();

  useEffect(() => {
    if (isPaid) {
      clearCart();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaid]);

  return null;
}
