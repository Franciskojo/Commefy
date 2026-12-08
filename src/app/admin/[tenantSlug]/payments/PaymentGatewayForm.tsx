"use client";

import React, { useActionState, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { savePaymentConfigAction } from "./actions";
import { Save, CheckCircle2, AlertCircle, Copy, Check, Zap } from "lucide-react";
import type { PaymentProviderName } from "@/lib/db/types";

interface PaymentGatewayFormProps {
  tenantSlug: string;
  initialProvider: PaymentProviderName;
  initialMode: "test" | "live";
  initialPublicKey: string;
  hasSecretConfigured: boolean;
  hasWebhookConfigured: boolean;
  webhookUrl: string;
}

export function PaymentGatewayForm({
  tenantSlug,
  initialProvider,
  initialMode,
  initialPublicKey,
  hasSecretConfigured,
  hasWebhookConfigured,
  webhookUrl,
}: PaymentGatewayFormProps) {
  const [state, formAction, isPending] = useActionState(savePaymentConfigAction, {});
  const [provider, setProvider] = useState<PaymentProviderName>(initialProvider);
  const [mode, setMode] = useState<"test" | "live">(initialMode);
  const [copied, setCopied] = useState(false);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const isPaystack = provider === "paystack";
  const isMock = provider === "mock";

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />

      {state?.success && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-sm font-medium">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{state.message}</span>
        </div>
      )}

      {state?.error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-3 text-rose-800 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{state.error}</span>
        </div>
      )}

      <Card className="space-y-6">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Provider Selection</CardTitle>
            {isPaystack && (
              <Badge variant="success">
                <Zap className="w-3 h-3 mr-1 inline" /> Primary Gateway
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Primary Payment Processor *
            </label>
            <select
              name="provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as PaymentProviderName)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="paystack">
                Paystack (Recommended — Cards, Bank Transfer, USSD, Mobile Money)
              </option>
              <option value="stripe">Stripe Checkout (Global)</option>
              <option value="mock">Commefy Mock Gateway (Local Development / Test)</option>
            </select>
          </div>

          {!isMock && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Environment Mode *
              </label>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="mode"
                    value="test"
                    checked={mode === "test"}
                    onChange={() => setMode("test")}
                  />
                  <span>Test Mode (Sandbox)</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="mode"
                    value="live"
                    checked={mode === "live"}
                    onChange={() => setMode("live")}
                  />
                  <span>Live Production Mode</span>
                </label>
              </div>
            </div>
          )}
        </CardContent>

        {!isMock && (
          <>
            <CardHeader className="pt-0">
              <CardTitle>{isPaystack ? "Paystack API Keys" : "API Credentials"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <Input
                label={isPaystack ? "Paystack Public Key" : "Public Key (Client-Safe)"}
                name="publicKey"
                defaultValue={initialPublicKey}
                placeholder={
                  isPaystack
                    ? mode === "live"
                      ? "pk_live_..."
                      : "pk_test_..."
                    : "pk_test_... or pk_live_..."
                }
                helperText={
                  isPaystack
                    ? "Found in Paystack Dashboard → Settings → API Keys & Webhooks."
                    : undefined
                }
              />

              <div>
                <Input
                  label={
                    isPaystack
                      ? "Paystack Secret Key * (Encrypted with AES-256-GCM)"
                      : "Secret Key * (Encrypted at rest)"
                  }
                  name="secretKey"
                  type="password"
                  placeholder={
                    hasSecretConfigured
                      ? "••••••••••••••••••••"
                      : isPaystack
                        ? mode === "live"
                          ? "sk_live_..."
                          : "sk_test_..."
                        : "sk_test_... or sk_live_..."
                  }
                  helperText={
                    hasSecretConfigured
                      ? "Your store's secret key is stored encrypted. Leave blank to keep existing key, or paste a new key to rotate."
                      : "Payments settle directly into the Paystack account that owns this Secret Key."
                  }
                />
                {hasSecretConfigured && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge variant="success">Merchant Key Configured</Badge>
                  </div>
                )}
              </div>

              {isPaystack ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Paystack Webhook URL
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyWebhook}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy URL
                        </>
                      )}
                    </button>
                  </div>
                  <code className="block text-xs font-mono text-indigo-700 bg-white px-3 py-2 rounded-lg border border-slate-200 break-all">
                    {webhookUrl}
                  </code>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Paste this URL into <strong>Paystack Dashboard → Settings → API Keys &amp; Webhooks</strong>.
                    Paystack automatically signs webhook events (<code>x-paystack-signature</code>) with your Secret Key above using HMAC-SHA512—no extra webhook secret needed.
                  </p>
                </div>
              ) : (
                <div>
                  <Input
                    label="Webhook Signing Secret (Encrypted at rest)"
                    name="webhookSecret"
                    type="password"
                    placeholder={hasWebhookConfigured ? "••••••••••••••••••••" : "e.g. whsec_..."}
                    helperText={
                      hasWebhookConfigured
                        ? "Webhook secret configured. Leave blank to keep existing secret."
                        : "Required to cryptographically verify incoming asynchronous payment notifications."
                    }
                  />
                  {hasWebhookConfigured && (
                    <div className="mt-1">
                      <Badge variant="success">Configured</Badge>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </>
        )}

        <CardContent className={!isMock ? "pt-0" : ""}>
          <div className="pt-2 flex justify-end">
            <Button type="submit" disabled={isPending}>
              <Save className="w-4 h-4 mr-1.5" />
              {isPending ? "Verifying & Saving..." : "Save Gateway Settings"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
