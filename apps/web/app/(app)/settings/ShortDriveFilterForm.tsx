
"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";

import {
  updateShortDriveFilter,
  type ShortDriveFilterResult,
} from "../../../lib/actions/shortDriveFilter";

import {
  SHORT_DRIVE_LIMITS_METERS,
  type ShortDriveLimitMeters,
} from "../../../lib/shortDriveFilter";

import { buttonClasses } from "../../../components/ui/Button";

const initialState: ShortDriveFilterResult = {
  ok: false,
};

export function ShortDriveFilterForm({
  currentLimit,
}: {
  currentLimit: ShortDriveLimitMeters;
}) {

  const t = useTranslations("settings");
  const tCommon = useTranslations("common");

  const [state, formAction, pending] = useActionState(
    updateShortDriveFilter,
    initialState,
  );

  return (
    <form
      action={formAction}
      className="flex flex-wrap items-center gap-3"
    >
      <label className="flex flex-wrap items-center gap-3 text-sm text-neutral-600 dark:text-neutral-400">
        {t("shortDriveFilter.label")}

        <select
          key={currentLimit}
          name="minimumMeters"
          defaultValue={String(currentLimit)}
          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
        >
          {SHORT_DRIVE_LIMITS_METERS.map((limit) => (
            <option key={limit} value={limit}>
              {limit === 0
                ? t("shortDriveFilter.disabled")
                : limit === 200
                  ? t("shortDriveFilter.recommended", {
                      meters: limit,
                    })
                  : t("shortDriveFilter.meters", {
                      meters: limit,
                    })}
            </option>
          ))}
        </select>
      </label>

      <button
        type="submit"
        disabled={pending}
        className={buttonClasses("secondary", "sm")}
      >
        {pending
          ? t("shortDriveFilter.saving")
          : tCommon("actions.save")}
      </button>

      {state.error && (
        <span
          role="alert"
          className="text-sm text-red-600 dark:text-red-400"
        >
          {state.error}
        </span>
      )}

      {state.ok && (
        <span
          role="status"
          className="text-sm text-emerald-600 dark:text-emerald-400"
        >
          {t("shortDriveFilter.saved")}
        </span>
      )}

      <p className="w-full text-xs text-neutral-500 dark:text-neutral-400">
        {t("shortDriveFilter.hint")}
      </p>
    </form>
  );
}
