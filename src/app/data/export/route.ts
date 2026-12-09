import { connection } from "next/server";
import { isSignedIn } from "@/app/session";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { exportCsv } from "@/lib/export";

/** Downloads the watchlists and watch history as one CSV file (see lib/export.ts). */
export async function GET() {
  // Keeps the database read out of the build (it would otherwise be prerendered).
  await connection();
  // The proxy already redirects signed-out requests; checked again in case a matcher misses this route.
  if (!(await isSignedIn())) return new Response("Not signed in", { status: 401 });
  return new Response(exportCsv(getDb(), DEFAULT_USER_ID), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nightjar-${localToday()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
