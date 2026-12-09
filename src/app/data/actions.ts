"use server";

import { redirect } from "next/navigation";
import { assertSignedIn } from "@/app/session";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { importCsv, type ImportSummary } from "@/lib/import";

/** Kept below `serverActions.bodySizeLimit` in next.config.ts, which counts the multipart overhead too. */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

/** Merges an uploaded export; the result (or the error) comes back in the /data query string. */
export async function importData(formData: FormData) {
  await assertSignedIn();
  const file = formData.get("file");

  let summary: ImportSummary | undefined;
  let error: string | undefined;
  if (!(file instanceof File) || file.size === 0) error = "Choose a file to import.";
  else if (file.size > MAX_IMPORT_BYTES) error = "The file is larger than 5 MB.";
  else {
    try {
      summary = await importCsv(getDb(), DEFAULT_USER_ID, await file.text());
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  // redirect() throws, so it stays outside the try.
  if (!summary) redirect(`/data?${new URLSearchParams({ error: error!.slice(0, 300) })}`);
  redirect(`/data?${new URLSearchParams(Object.entries(summary).map(([key, value]) => [key, String(value)]))}`);
}
