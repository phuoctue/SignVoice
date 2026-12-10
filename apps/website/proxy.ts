import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "./lib/i18n/routing.ts";
import { LOCALE_KEY, pathLocale, unprefixedPath } from "./lib/i18n/types.ts";

const localize = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const original = unprefixedPath(path);
  const destination = request.nextUrl.clone();
  destination.host = request.headers.get("host") ?? request.nextUrl.host;
  if (pathLocale(path) === "en" && (original === "/app" || original.startsWith("/app/"))) {
    return new NextResponse(null, { status: 404 });
  }
  if (path === "/" && request.cookies.get(LOCALE_KEY)?.value === "en") {
    destination.pathname = "/en";
    return NextResponse.redirect(destination);
  }
  const response = localize(request);
  if (!response.headers.has("location")) {
    // VI keeps its existing routes; the small /en route adapters reuse the same page implementations.
    response.headers.delete("x-middleware-rewrite");
    response.headers.set("x-middleware-next", "1");
  }
  return response;
}

export const config = {
  matcher: ["/", "/en/:path*", "/tu-dien/:path*", "/bo-suu-tap/:path*", "/dang-nhap", "/dang-ky", "/quen-mat-khau", "/dat-lai-mat-khau"],
};
