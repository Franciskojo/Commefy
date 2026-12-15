"use client";

import React, { createContext, useContext } from "react";
import { storeHref } from "@/lib/tenant/urls";

interface StorefrontContextValue {
  basePath: string;
  storeSlug: string;
  platformUrl: string;
  href: (subPath?: string) => string;
}

const StorefrontContext = createContext<StorefrontContextValue | undefined>(undefined);

export function StorefrontProvider({
  basePath,
  storeSlug,
  platformUrl,
  children,
}: {
  basePath: string;
  storeSlug: string;
  platformUrl: string;
  children: React.ReactNode;
}) {
  return (
    <StorefrontContext.Provider
      value={{
        basePath,
        storeSlug,
        platformUrl,
        href: (subPath = "") => storeHref(basePath, subPath),
      }}
    >
      {children}
    </StorefrontContext.Provider>
  );
}

export function useStorefrontUrl(): StorefrontContextValue {
  const ctx = useContext(StorefrontContext);
  if (!ctx) {
    return {
      basePath: "",
      storeSlug: "",
      platformUrl: "/",
      href: (subPath = "") => storeHref("", subPath),
    };
  }
  return ctx;
}
