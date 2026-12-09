"use client";

import React, { useTransition } from "react";
import { swal, isNextRedirectError } from "./sweet-alert";

export interface SweetActionResult {
  success?: boolean;
  message?: string;
  error?: string;
}

interface SweetFormProps extends Omit<React.FormHTMLAttributes<HTMLFormElement>, "action"> {
  action: (formData: FormData) => Promise<SweetActionResult | void>;
  successTitle?: string;
  successText?: string;
  errorTitle?: string;
  /** Optional confirmation modal shown BEFORE executing the POST/PATCH/DELETE action */
  confirmTitle?: string;
  confirmText?: string;
  confirmButtonText?: string;
  confirmDanger?: boolean;
  resetOnSuccess?: boolean;
}

export function SweetForm({
  action,
  successTitle = "Saved Successfully!",
  successText,
  errorTitle = "Request Failed",
  confirmTitle,
  confirmText,
  confirmButtonText,
  confirmDanger = true,
  resetOnSuccess = false,
  children,
  ...formProps
}: SweetFormProps) {
  const [isPending, startTransition] = useTransition();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const formData = new FormData(formEl);

    if (confirmTitle) {
      const ok = await swal.confirm({
        title: confirmTitle,
        text: confirmText,
        confirmText: confirmButtonText || "Yes, Proceed",
        danger: confirmDanger,
      });
      if (!ok) return;
    }

    startTransition(async () => {
      try {
        const res = await action(formData);
        if (res && typeof res === "object" && "error" in res && res.error) {
          await swal.error(errorTitle, res.error);
          return;
        }
        if (resetOnSuccess) {
          formEl.reset();
        }
        const msg =
          (res && typeof res === "object" && "message" in res && res.message) || successText;
        await swal.success(successTitle, msg);
      } catch (err) {
        if (isNextRedirectError(err)) {
          swal.success(successTitle, successText);
          throw err;
        }
        await swal.error(
          errorTitle,
          err instanceof Error ? err.message : "An unexpected error occurred.",
        );
      }
    });
  };

  return (
    <form {...formProps} onSubmit={handleSubmit} data-pending={isPending ? "true" : undefined}>
      {children}
    </form>
  );
}
