import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

const PUBLIC_PATHS = ["/login"];
const ACCESS_COOKIE = "ri_access";

/**
 * Hidden-link gate. When PORTAL_ACCESS_KEY is set, the whole site answers 404
 * until the visitor has opened the private link /k/<key> once on that device.
 * The key is kept in an httpOnly cookie. Login is still required after that.
 */
function accessGate(request: NextRequest): NextResponse | null {
  const key = process.env.PORTAL_ACCESS_KEY;
  if (!key) return null;
  const path = request.nextUrl.pathname;

  if (path.startsWith("/k/")) {
    if (path.slice(3) !== key) return notFound();
    const url = request.nextUrl.clone();
    // Email links carry ?next= so the hidden link can take people straight to the page.
    const next = request.nextUrl.searchParams.get("next") ?? "";
    url.pathname = "/login";
    url.search = next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? `?next=${encodeURIComponent(next)}` : "";
    const res = NextResponse.redirect(url);
    res.cookies.set(ACCESS_COOKIE, key, {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
    });
    return res;
  }
  if (request.cookies.get(ACCESS_COOKIE)?.value !== key) return notFound();
  return null;
}

function notFound() {
  return new NextResponse("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain", "x-robots-tag": "noindex, nofollow" },
  });
}

/** Refreshes the Supabase session on every request and guards private pages. */
export async function proxy(request: NextRequest) {
  const blocked = accessGate(request);
  if (blocked) return blocked;

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers ?? {})) {
          response.headers.set(key, value);
        }
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = path === "/" ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf)$).*)"],
};
