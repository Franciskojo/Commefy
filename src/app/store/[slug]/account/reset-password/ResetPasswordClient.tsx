"use client";

import { Suspense, useActionState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { customerResetPasswordAction } from "./actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Lock, ArrowRight, ArrowLeft } from "lucide-react";
import { swal } from "@/components/ui/sweet-alert";

function ResetPasswordInner({
  slug,
  storeName,
  primaryColor,
}: {
  slug: string;
  storeName: string;
  primaryColor: string;
}) {
  const [state, formAction, isPending] = useActionState(customerResetPasswordAction, {});
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  useEffect(() => {
    if (state?.error) {
      swal.error("Reset Failed", state.error);
    }
  }, [state]);

  return (
    <Card className="shadow-xl border-slate-200">
      <CardHeader>
        <CardTitle className="text-xl font-bold text-slate-900">Create a new password</CardTitle>
        <CardDescription>Set a new password for your {storeName} account.</CardDescription>
      </CardHeader>
      <CardContent>
        {!token && (
          <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs font-medium">
            Reset token is missing from the link. Please{" "}
            <Link href={`/store/${slug}/account/forgot-password`} className="underline font-bold">
              request a new reset link
            </Link>
            .
          </div>
        )}

        {state?.error && (
          <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
            {state.error}
          </div>
        )}

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="token" value={token} />

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              New Password * (min 8 chars)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                name="password"
                type="password"
                required
                minLength={8}
                placeholder="••••••••••••"
                autoComplete="new-password"
                className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Confirm New Password *</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                placeholder="••••••••••••"
                autoComplete="new-password"
                className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={isPending || !token}
            style={{ backgroundColor: primaryColor }}
            className="w-full text-white font-bold py-2.5 rounded-xl transition-all shadow-md mt-2"
          >
            {isPending ? "Updating password..." : "Update Password"}
            <ArrowRight className="w-4 h-4 ml-1.5" />
          </Button>
        </form>
      </CardContent>
      <CardFooter className="flex flex-col gap-2 border-t border-slate-100 pt-4 text-center">
        <Link
          href={`/store/${slug}/account/login`}
          className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700 hover:text-indigo-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Return to Sign In
        </Link>
      </CardFooter>
    </Card>
  );
}

export function ResetPasswordClient(props: {
  slug: string;
  storeName: string;
  primaryColor: string;
}) {
  return (
    <Suspense>
      <ResetPasswordInner {...props} />
    </Suspense>
  );
}
