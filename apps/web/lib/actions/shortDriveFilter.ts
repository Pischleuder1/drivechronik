
"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { settings } from "@drivechronik/db";

import { db } from "../db";
import { validateSession } from "../auth/session";
import { SHORT_DRIVE_LIMIT_KEY } from "../appSettings";
import { SHORT_DRIVE_LIMITS_METERS } from "../shortDriveFilter";

export interface ShortDriveFilterResult {
  ok: boolean;
  error?: string;
}

export async function updateShortDriveFilter(
  _prev: ShortDriveFilterResult,
  formData: FormData,
): Promise<ShortDriveFilterResult> {

  const user = await validateSession();
  const t = await getTranslations("settings");

  if (!user) {
    return {
      ok: false,
      error: t("errors.notAuthenticated"),
    };
  }

  const raw = formData.get("minimumMeters");

  const limit = SHORT_DRIVE_LIMITS_METERS.find(
    (value) => String(value) === raw,
  );

  if (limit === undefined) {
    return {
      ok: false,
      error: t("shortDriveFilter.invalid"),
    };
  }

  await db
    .insert(settings)
    .values({
      key: SHORT_DRIVE_LIMIT_KEY,
      value: limit,
    })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: limit,
        updatedAt: new Date(),
      },
    });

  revalidatePath("/settings");
  revalidatePath("/");
  revalidatePath("/day/[date]", "page");

  return { ok: true };
}
