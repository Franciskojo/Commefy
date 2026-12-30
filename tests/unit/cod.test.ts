import { describe, it, expect } from "vitest";
import {
  VALID_ORDER_TRANSITIONS,
  canTransitionOrder,
  assertValidOrderTransition,
} from "@/features/orders/state-machine";
import { VALIDATORS } from "@/lib/db/indexes";

describe("Payment on Delivery Order Lifecycle Transitions", () => {
  it("allows processing COD orders to transition directly to delivered or shipped", () => {
    expect(VALID_ORDER_TRANSITIONS.processing).toContain("delivered");
    expect(VALID_ORDER_TRANSITIONS.processing).toContain("shipped");
    expect(VALID_ORDER_TRANSITIONS.processing).toContain("cancelled");

    expect(canTransitionOrder("processing", "delivered")).toBe(true);
    expect(canTransitionOrder("processing", "shipped")).toBe(true);
    expect(canTransitionOrder("shipped", "delivered")).toBe(true);
    expect(canTransitionOrder("processing", "cancelled")).toBe(true);
  });

  it("blocks invalid transitions from terminal cancelled/refunded states", () => {
    expect(canTransitionOrder("cancelled", "delivered")).toBe(false);
    expect(canTransitionOrder("cancelled", "processing")).toBe(false);
    expect(canTransitionOrder("refunded", "delivered")).toBe(false);
    expect(() => assertValidOrderTransition("cancelled", "delivered")).toThrow(
      "Invalid order status transition from 'cancelled' to 'delivered'",
    );
  });

  it("allows 'cod' provider in the MongoDB payments JSON schema validator", () => {
    const providerProp = (VALIDATORS.payments.properties as Record<string, { enum: string[] }>)
      .provider;
    expect(providerProp.enum).toContain("cod");
  });
});
