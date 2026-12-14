import { NextRequest, NextResponse } from "next/server";
import { isHttpsRequest, isSameOriginRequest } from "@/lib/security";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const SENSITIVE_PATH_PATTERNS = [
  /^\/\.env/i,
  /^\/\.git/i,
  /^\/data(?:\/|$)/i,
  /^\/server\.mjs$/i,
  /^\/tsconfig/i,
  /^\/package(?:-lock)?\.json$/i,
];

/**
 * Next.js 16 Proxy enforcing hidden admin route protection, dotfile blocking,
 * Same-Origin CSRF checks on mutating API routes, and conditional HTTPS HSTS.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Block probes for dotfiles, DB files, or server config files
  if (SENSITIVE_PATH_PATTERNS.some((re) => re.test(pathname))) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // 2. Hide/protect any /admin or /api/admin paths by default
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api/admin" ||
    pathname.startsWith("/api/admin/")
  ) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // 3. Enforce Same-Origin / Sec-Fetch-Site checks on mutating API routes (CSRF + CORS protection)
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method)) {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: "Cross-origin request forbidden." },
        { status: 403 }
      );
    }
  }

  const response = NextResponse.next();

  // 4. Add HSTS strictly on HTTPS requests (avoid breaking http://localhost)
  if (isHttpsRequest(request)) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }

  if (pathname.startsWith("/api/")) {
    response.headers.set("Cache-Control", "no-store");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|stockfish/).*)",
  ],
};
