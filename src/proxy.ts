import { NextResponse, type NextRequest } from "next/server";
import { configuredPassword, SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

// With NIGHTJAR_PASSWORD set, every page and Server Action needs a valid session cookie.
// Server Actions are POSTs to the page URL, so this covers them too; each action also
// checks again (assertSignedIn) in case a route ever slips past the matcher.
export function proxy(request: NextRequest) {
  const password = configuredPassword();
  if (!password || request.nextUrl.pathname === "/login") return NextResponse.next();
  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value, password)) return NextResponse.next();

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Not signed in", { status: 401 });
  }

  const from = request.nextUrl.clone();
  from.searchParams.delete("_rsc");
  const next = from.pathname + from.search;

  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  // Framework assets and the favicon carry no user data, and the login page needs them.
  matcher: ["/((?!_next/|__nextjs|icon.png|favicon.ico).*)"],
};
