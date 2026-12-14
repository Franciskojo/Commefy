"use client";

import { useActionState, useState, useEffect } from "react";
import Link from "next/link";
import { registerAction } from "./actions";
import { swal } from "@/components/ui/sweet-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { PasswordInput } from "@/components/ui/password-input";
import { Store, User, Mail, Lock, Sparkles } from "lucide-react";

export default function RegisterPage() {
  const [state, formAction, isPending] = useActionState(registerAction, {});
  const [storeName, setStoreName] = useState("");

  useEffect(() => {
    if (state?.error) {
      swal.error("Store Registration Failed", state.error);
    }
  }, [state]);

  const suggestedSlug = storeName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return (
    <div className="min-h-dvh bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-6 sm:py-12 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[700px] h-[400px] bg-indigo-600/10 blur-[150px] rounded-full pointer-events-none" />

      <div className="w-full max-w-lg relative z-10">
        <div className="text-center mb-5 sm:mb-8">
          <Link href="/" className="inline-flex items-center gap-2.5 group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/commefy-icon.svg"
              alt="Commefy"
              className="w-10 h-10 rounded-xl shadow-lg shadow-indigo-600/30 group-hover:scale-105 transition-transform"
            />
            <span className="text-2xl font-black text-white tracking-tight">Commefy</span>
          </Link>
          <h2 className="mt-4 text-xl sm:text-2xl font-extrabold text-white tracking-tight">Create your digital storefront</h2>
        </div>

        <Card className="bg-slate-900/80 border-slate-800/80 backdrop-blur-xl shadow-2xl">
          <CardContent className="p-4 sm:p-6 pt-5 sm:pt-6">
            {state?.error && (
              <div className="mb-4 p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                {state.error}
              </div>
            )}

            <form action={formAction} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Store Name *</label>
                <div className="relative">
                  <Store className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    name="storeName"
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Apex Apparel"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Store Subdomain / Slug *</label>
                <div className="flex w-full rounded-xl overflow-hidden border border-slate-700/80 bg-slate-950/60 focus-within:ring-2 focus-within:ring-indigo-500">
                  <input
                    name="desiredSlug"
                    type="text"
                    required
                    defaultValue={suggestedSlug}
                    key={suggestedSlug}
                    placeholder="apex-apparel"
                    className="min-w-0 w-full flex-1 min-h-[44px] px-3.5 py-2.5 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
                  />
                  <span className="shrink-0 whitespace-nowrap px-2.5 sm:px-3.5 py-2.5 bg-slate-800/80 text-[11px] sm:text-xs text-slate-400 font-mono flex items-center">
                    .commefy.store
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Owner Full Name *</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      name="ownerName"
                      type="text"
                      required
                      placeholder="Jane Doe"
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Default Currency</label>
                  <select
                    name="currency"
                    defaultValue="USD"
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  >
                    <option value="GHS" className="bg-slate-900 text-white">GHS (GH₵) - Ghanaian Cedi</option>
                    <option value="NGN" className="bg-slate-900 text-white">NGN (₦) - Nigerian Naira</option>
                    <option value="KES" className="bg-slate-900 text-white">KES (KSh) - Kenyan Shilling</option>
                    <option value="ZAR" className="bg-slate-900 text-white">ZAR (R) - South African Rand</option>
                    <option value="USD" className="bg-slate-900 text-white">USD ($) - US Dollar</option>
                    <option value="EUR" className="bg-slate-900 text-white">EUR (€) - Euro</option>
                    <option value="GBP" className="bg-slate-900 text-white">GBP (£) - British Pound</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Owner Work Email *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    name="ownerEmail"
                    type="email"
                    required
                    placeholder="founder@example.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Password * (min 8 chars)</label>
                <PasswordInput
                  name="password"
                  required
                  placeholder="••••••••••••"
                  autoComplete="new-password"
                  leftIcon={<Lock className="w-4 h-4 text-slate-500" />}
                  toggleClassName="text-slate-400 hover:text-slate-200"
                  className="w-full min-h-[44px] pl-10 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                />
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={isPending}
                  className="w-full min-h-[46px] bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-indigo-600/30"
                >
                  {isPending ? (
                    "Provisioning your store..."
                  ) : (
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4" /> Create Store & Launch Admin
                    </span>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
          <CardFooter className="p-4 sm:p-6 flex flex-col gap-3 border-t border-slate-800/80 pt-4 text-center">
            <p className="text-xs text-slate-400">
              Already have a Commefy account?{" "}
              <Link href="/auth/login" className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-4">
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
