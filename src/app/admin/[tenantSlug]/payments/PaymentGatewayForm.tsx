"use client";

import React, { useActionState, useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { savePaymentConfigAction, connectPaystackSubaccountAction } from "./actions";
import { swal } from "@/components/ui/sweet-alert";
import {
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Zap,
  Landmark,
  KeyRound,
  Loader2,
} from "lucide-react";
import type { PaymentProviderName, PaystackSubaccountInfo } from "@/lib/db/types";
import type { PaystackBankOption, PaystackCountry } from "@/lib/payments/paystack";

interface PaymentGatewayFormProps {
  tenantSlug: string;
  initialProvider: PaymentProviderName;
  initialPayoutMode: "subaccount" | "custom_keys";
  initialMode: "test" | "live";
  initialPublicKey: string;
  hasSecretConfigured: boolean;
  hasWebhookConfigured: boolean;
  subaccountEnabledOnPlatform: boolean;
  platformFeePercent: number;
  existingSubaccount?: PaystackSubaccountInfo;
  initialCountry: PaystackCountry;
  banks: PaystackBankOption[];
  webhookUrl: string;
}

export function PaymentGatewayForm({
  tenantSlug,
  initialProvider,
  initialPayoutMode,
  initialMode,
  initialPublicKey,
  hasSecretConfigured,
  hasWebhookConfigured,
  subaccountEnabledOnPlatform,
  platformFeePercent,
  existingSubaccount,
  initialCountry,
  banks: initialBanks,
  webhookUrl,
}: PaymentGatewayFormProps) {
  const [keyState, keyFormAction, isKeyPending] = useActionState(savePaymentConfigAction, {});
  const [subState, subFormAction, isSubPending] = useActionState(
    connectPaystackSubaccountAction,
    {},
  );

  useEffect(() => {
    if (subState?.success) {
      swal.success("Bank Payout Connected!", subState.message);
    } else if (subState?.error) {
      swal.error("Bank Connection Failed", subState.error);
    }
  }, [subState]);

  useEffect(() => {
    if (keyState?.success) {
      swal.success("Gateway Settings Saved!", keyState.message);
    } else if (keyState?.error) {
      swal.error("Could Not Save Gateway", keyState.error);
    }
  }, [keyState]);

  const [payoutTab, setPayoutTab] = useState<"subaccount" | "custom_keys">(initialPayoutMode);
  const [provider, setProvider] = useState<PaymentProviderName>(initialProvider);
  const [mode, setMode] = useState<"test" | "live">(initialMode);
  const [copied, setCopied] = useState(false);

  // Live country + bank list + account resolution state
  const [country, setCountry] = useState<PaystackCountry>(initialCountry);
  const [banks, setBanks] = useState<PaystackBankOption[]>(initialBanks);
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [bankCode, setBankCode] = useState(existingSubaccount?.bankCode || initialBanks[0]?.code || "");
  const [accountNumber, setAccountNumber] = useState("");
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const handleCountryChange = async (nextCountry: PaystackCountry) => {
    setCountry(nextCountry);
    setResolvedName(null);
    setResolveError(null);
    setLoadingBanks(true);
    try {
      const res = await fetch(
        `/api/admin/${tenantSlug}/paystack/banks?country=${encodeURIComponent(nextCountry)}`,
        { credentials: "same-origin" },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.banks) && data.banks.length > 0) {
        setBanks(data.banks);
        setBankCode(data.banks[0].code);
      }
    } finally {
      setLoadingBanks(false);
    }
  };

  useEffect(() => {
    const clean = accountNumber.replace(/\D/g, "");
    if (clean.length < 9 || !bankCode || !subaccountEnabledOnPlatform) {
      setResolvedName(null);
      setResolveError(null);
      return;
    }

    let active = true;
    const debounce = setTimeout(() => {
      setResolving(true);
      setResolveError(null);

      fetch(`/api/admin/${tenantSlug}/paystack/resolve-account`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ accountNumber: clean, bankCode }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!active) return;
          setResolving(false);
          if (res.ok && data.accountName) {
            setResolvedName(data.accountName);
            setResolveError(null);
          } else {
            setResolvedName(null);
            setResolveError(data?.error?.message || "Could not auto-verify account name");
          }
        })
        .catch(() => {
          if (active) setResolving(false);
        });
    }, 450);

    return () => {
      active = false;
      clearTimeout(debounce);
    };
  }, [accountNumber, bankCode, subaccountEnabledOnPlatform, tenantSlug]);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const activeFeedback = payoutTab === "subaccount" ? subState : keyState;
  const merchantSharePercent = Math.max(0, 100 - platformFeePercent);
  const isPaystack = provider === "paystack";
  const isMock = provider === "mock";

  return (
    <div className="space-y-6">
      {/* Payout Mode Switcher Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1.5 bg-slate-100 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={() => setPayoutTab("subaccount")}
          className={`flex items-center gap-3 p-3.5 rounded-xl text-left transition-all cursor-pointer ${
            payoutTab === "subaccount"
              ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              payoutTab === "subaccount"
                ? "bg-indigo-600 text-white"
                : "bg-slate-200 text-slate-600"
            }`}
          >
            <Landmark className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">1-Click Bank Payout</span>
              <Badge variant="success">Fastest</Badge>
            </div>
            <p className="text-[11px] text-slate-500">
              Enter your bank account — no Paystack signup needed
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setPayoutTab("custom_keys")}
          className={`flex items-center gap-3 p-3.5 rounded-xl text-left transition-all cursor-pointer ${
            payoutTab === "custom_keys"
              ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              payoutTab === "custom_keys"
                ? "bg-indigo-600 text-white"
                : "bg-slate-200 text-slate-600"
            }`}
          >
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <span className="text-sm font-bold block">Own Gateway API Keys</span>
            <p className="text-[11px] text-slate-500">
              Bring your own Paystack / Stripe keys (0% platform fee)
            </p>
          </div>
        </button>
      </div>

      {activeFeedback?.success && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-sm font-medium">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{activeFeedback.message}</span>
        </div>
      )}

      {activeFeedback?.error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-3 text-rose-800 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{activeFeedback.error}</span>
        </div>
      )}

      {/* TAB 1: 1-CLICK BANK PAYOUT (PAYSTACK SUBACCOUNT) */}
      {payoutTab === "subaccount" ? (
        <form action={subFormAction}>
          <input type="hidden" name="tenantSlug" value={tenantSlug} />

          <Card className="space-y-6">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Direct Bank Settlement (Paystack Subaccount)</CardTitle>
                  <p className="text-xs text-slate-500 mt-1">
                    Customers pay via Card, Bank Transfer, or USSD. Paystack automatically splits and settles{" "}
                    <strong>{merchantSharePercent}%</strong> directly to your bank account ({platformFeePercent}% Commefy fee).
                  </p>
                </div>
                {existingSubaccount && initialPayoutMode === "subaccount" && (
                  <Badge variant="success">Active Payout Account</Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {existingSubaccount && (
                <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Connected Settlement Bank
                    </span>
                    <p className="text-sm font-extrabold text-slate-900">
                      {existingSubaccount.accountName}
                    </p>
                    <p className="text-xs text-slate-600">
                      {existingSubaccount.bankName} · {existingSubaccount.accountNumberMasked}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="inline-block font-mono text-xs px-2.5 py-1 rounded-md bg-white border border-emerald-200 text-emerald-800 font-semibold">
                      {existingSubaccount.subaccountCode}
                    </span>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Platform fee: {existingSubaccount.percentageCharge}%
                    </p>
                  </div>
                </div>
              )}

              {!subaccountEnabledOnPlatform && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong>Platform Setup Note:</strong> Add <code>PAYSTACK_SECRET_KEY</code> in your platform{" "}
                  <code>.env.local</code> / Vercel environment variables to enable 1-click merchant bank verification and automatic split commissions.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Country *
                  </label>
                  <select
                    name="country"
                    value={country}
                    onChange={(e) => handleCountryChange(e.target.value as PaystackCountry)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ghana">Ghana (GHS — Banks &amp; MoMo)</option>
                    <option value="nigeria">Nigeria (NGN)</option>
                    <option value="kenya">Kenya (KES — Banks &amp; M-PESA)</option>
                    <option value="south africa">South Africa (ZAR)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Settlement Bank / MoMo *
                  </label>
                  <select
                    name="bankCode"
                    value={bankCode}
                    disabled={loadingBanks}
                    onChange={(e) => setBankCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                  >
                    {banks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Input
                    label="Account / MoMo Number *"
                    name="accountNumber"
                    required
                    maxLength={16}
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                    placeholder={country === "ghana" ? "024xxxxxxx or 13-digit acct" : "0123456789"}
                    helperText={
                      country === "ghana"
                        ? "Enter 10-digit MoMo or 13-digit Ghana bank account."
                        : "Account holder name is verified automatically."
                    }
                  />
                </div>
              </div>

              {resolving && (
                <div className="flex items-center gap-2 text-xs text-indigo-600 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" /> Verifying account holder name with bank...
                </div>
              )}

              {resolvedName && !resolving && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center gap-2.5 text-xs font-bold text-indigo-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Verified Account Name: {resolvedName}</span>
                </div>
              )}

              {resolveError && !resolving && (
                country === "nigeria" ? (
                  <p className="text-xs font-medium text-rose-600">{resolveError}</p>
                ) : (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                    <p className="font-semibold">
                      Live name preview unavailable for this provider ({resolveError})
                    </p>
                    <p className="text-amber-800">
                      Telecel Cash (Vodafone), AT Money, and some Ghana/Kenya providers do not
                      always support instant name preview. Make sure you entered an active 10-digit
                      local wallet number (e.g. <code>020xxxxxxx</code> / <code>050xxxxxxx</code>),
                      then click <strong>Verify &amp; Connect Bank Account</strong> to register it
                      directly with Paystack.
                    </p>
                  </div>
                )
              )}

              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={isSubPending}>
                  <Landmark className="w-4 h-4 mr-1.5" />
                  {isSubPending
                    ? "Verifying & Provisioning..."
                    : existingSubaccount
                      ? "Update Payout Bank Account"
                      : "Verify & Connect Bank Account"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      ) : (
        /* TAB 2: CUSTOM GATEWAY API KEYS */
        <form action={keyFormAction}>
          <input type="hidden" name="tenantSlug" value={tenantSlug} />

          <Card className="space-y-6">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Custom Gateway Credentials</CardTitle>
                {isPaystack && (
                  <Badge variant="success">
                    <Zap className="w-3 h-3 mr-1 inline" /> 0% Platform Fee
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Payment Processor *
                </label>
                <select
                  name="provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as PaymentProviderName)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="paystack">
                    Paystack (Cards, Bank Transfer, USSD, Mobile Money)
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
                    <div className="w-full">
                      <label htmlFor="secret-key" className="block text-sm font-medium text-slate-700 mb-1.5">
                        {isPaystack
                          ? "Paystack Secret Key * (Encrypted with AES-256-GCM)"
                          : "Secret Key * (Encrypted at rest)"}
                      </label>
                      <PasswordInput
                        id="secret-key"
                        name="secretKey"
                        placeholder={
                          hasSecretConfigured
                            ? "••••••••••••••••••••"
                            : isPaystack
                              ? mode === "live"
                                ? "sk_live_..."
                                : "sk_test_..."
                              : "sk_test_... or sk_live_..."
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        {hasSecretConfigured
                          ? "Your store's secret key is stored encrypted. Leave blank to keep existing key, or paste a new key to rotate."
                          : "Payments settle 100% directly into the Paystack account that owns this Secret Key."}
                      </p>
                    </div>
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
                      </p>
                    </div>
                  ) : (
                    <div className="w-full">
                      <label htmlFor="webhook-secret" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Webhook Signing Secret (Encrypted at rest)
                      </label>
                      <PasswordInput
                        id="webhook-secret"
                        name="webhookSecret"
                        placeholder={hasWebhookConfigured ? "••••••••••••••••••••" : "e.g. whsec_..."}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        {hasWebhookConfigured
                          ? "Webhook secret configured. Leave blank to keep existing secret."
                          : "Required to cryptographically verify incoming asynchronous payment notifications."}
                      </p>
                    </div>
                  )}
                </CardContent>
              </>
            )}

            <CardContent className={!isMock ? "pt-0" : ""}>
              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={isKeyPending}>
                  <Save className="w-4 h-4 mr-1.5" />
                  {isKeyPending ? "Verifying & Saving..." : "Save Gateway Settings"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
