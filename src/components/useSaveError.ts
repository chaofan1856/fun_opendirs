"use client";

import { App } from "antd";
import { getDict } from "@/lib/i18n";

/** Tells the member why a save or follow did not go through: their limit is reached, or something went wrong. */
export function useSaveError(locale: string) {
  const { message } = App.useApp();
  return (status: number) => {
    const d = getDict(locale as Parameters<typeof getDict>[0]);
    message.error(status === 409 ? d.meLimit : d.authErrMail);
  };
}
