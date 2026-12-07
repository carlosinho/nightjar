import { cookies } from "next/headers";
import { configuredPassword, SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

/** True when auth is off, or the request carries a valid session cookie. */
export async function isSignedIn(): Promise<boolean> {
  const password = configuredPassword();
  if (!password) return true;
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value, password);
}

/** The proxy already turns signed-out requests away; Server Actions repeat the check in case a matcher misses one. */
export async function assertSignedIn(): Promise<void> {
  if (!(await isSignedIn())) throw new Error("Not signed in");
}
