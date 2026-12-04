import { NextResponse, type NextRequest } from "next/server";

import { ADMIN_REALM, checkAdminAccess, FAILED_ATTEMPTS_WINDOW_MS } from "./auth";

/**
 * The /admin gate: HTTP Basic auth against `ADMIN_PASSWORD`. Kept apart from
 * the other middleware work (the QR redirect) so a bug in one can't take the
 * other down; it fails closed — if it throws, Next answers 500, never the page.
 */
export async function guardAdmin(request: NextRequest): Promise<NextResponse> {
  const access = await checkAdminAccess(request.headers);
  if (access === "granted") return NextResponse.next();
  if (access === "limited") {
    return new NextResponse("Too many failed attempts. Try again later.", {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(FAILED_ATTEMPTS_WINDOW_MS / 1000),
      },
    });
  }

  const configured = Boolean(process.env.ADMIN_PASSWORD);
  return new NextResponse(
    configured ? "Authentication required" : "Admin is disabled: ADMIN_PASSWORD is not set",
    {
      status: configured ? 401 : 503,
      headers: {
        "Cache-Control": "no-store",
        ...(configured && {
          "WWW-Authenticate": `Basic realm="${ADMIN_REALM}", charset="UTF-8"`,
        }),
      },
    },
  );
}
