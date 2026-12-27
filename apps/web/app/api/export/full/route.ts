import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";

import { validateSession } from "../../../../lib/auth/session";
import { buildFullDataExport } from "../../../../lib/exports/fullDataExport";

import {
  TeslaPdfExportError,
} from "../../../../lib/exports/teslaPdfExport";

export const dynamic = "force-dynamic";

export async function GET() {
  const t = await getTranslations("exports");

  const user = await validateSession();

  if (!user) {
    return NextResponse.json(
      {
        error: t("errors.notAuthenticated"),
      },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  let result: Awaited<
    ReturnType<typeof buildFullDataExport>
  >;

  try {
    result = await buildFullDataExport();
  } catch (error) {
    if (error instanceof TeslaPdfExportError) {
      return NextResponse.json(
        {
          error: t(
            error.code === "pdf_export_size"
              ? "errors.pdfExportTooLarge"
              : "errors.pdfExportIntegrity",
          ),
        },
        {
          status:
            error.code === "pdf_export_size"
              ? 413
              : 409,
          headers: {
            "Cache-Control": "private, no-store",
          },
        },
      );
    }

    throw error;
  }

  const body = new ArrayBuffer(
    result.bytes.byteLength,
  );
  new Uint8Array(body).set(result.bytes);

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition":
        `attachment; filename="${result.filename}"`,
      "Content-Length":
        String(result.bytes.byteLength),
      "Cache-Control":
        "private, no-store, max-age=0",
      "X-DriveChronik-Export-Format":
        "drivechronik-full-data-export",
      "X-DriveChronik-Export-Version":
        String(result.manifest.formatVersion),
    },
  });
}
