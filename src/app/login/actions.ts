"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  checkPassword,
  configuredPassword,
  createSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  safeNextPath,
} from "@/lib/auth";

/** Wrong passwords wait this long before the form comes back, to slow down guessing. */
const FAILED_LOGIN_DELAY_MS = 1000;

export async function login(next: string, formData: FormData) {
  const target = safeNextPath(next);
  const password = configuredPassword();
  if (!password) redirect(target);

  if (!checkPassword(formData.get("password"), password)) {
    await new Promise((resolve) => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
    redirect(target === "/" ? "/login?error=1" : `/login?error=1&next=${encodeURIComponent(target)}`);
  }

  // Behind an HTTPS reverse proxy the request arrives with x-forwarded-proto: https.
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim();
  (await cookies()).set(SESSION_COOKIE, createSessionToken(password), {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  redirect(target);
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
