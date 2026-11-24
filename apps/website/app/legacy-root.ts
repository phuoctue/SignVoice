import { oauthReturnKey } from "../lib/auth-rules.ts";
import { publicRoutes, publicSharedPath } from "../lib/legacy-routes.ts";
import { resetPasswordPath } from "../lib/reset-password.ts";

/** Sends Flutter hash links on "/" to Next. A fragment can hold a secret, so only route-shaped values may enter a query string. */
export const legacyRootScript = `(() => {
  const publicRoutes = ${JSON.stringify(publicRoutes)};
  const hex = "[a-fA-F0-9]{24}|[a-f0-9]{32}";
  const word = "[a-z]{1,16}(?:-[a-z]{1,16}){0,3}";
  const routePattern = new RegExp("^/(?:SS?[0-9]{2}|" + word + "(?:/(?:" + hex + "|" + word + ")){0,3})$");
  const queryPattern = /^(?:tab=[0-2]|study=1|entryId=[a-fA-F0-9]{24})$/;
  const withSlash = (route) => route.startsWith("/") ? route : "/" + route;
  const forwardLegacyHash = (fragment) => {
    if (location.pathname !== "/" || !/^#(?:\\/(?![\\/\\\\])|SS?\\d{2}(?:[/?]|$))/.test(fragment)) return;
    const [hash, query = ""] = fragment.split("?", 2);
    const params = new URLSearchParams(query);
    const route = withSlash(hash.slice(1));
    if (route === "/oauth-complete") {
      let returnTo = null;
      try { returnTo = sessionStorage.getItem(${JSON.stringify(oauthReturnKey)}); } catch {}
      const target = new URLSearchParams();
      if (returnTo !== null) target.set("oauth", params.get("error") ?? "");
      if (returnTo) target.set("returnTo", returnTo);
      location.replace("/dang-nhap" + (returnTo === null ? "" : "?" + target));
      return;
    }
    if (route === "/reset-password") {
      // Only the fragment carries the token; the Next page reads and clears it.
      const token = params.get("token") ?? "";
      location.replace(${JSON.stringify(resetPasswordPath)} + (/^[a-f0-9]{64}$/.test(token) ? "#token=" + token : ""));
      return;
    }
    const entry = /^\\/dictionary\\/([a-fA-F0-9]{24})$/.exec(route);
    if (entry) {
      location.replace("/tu-dien/" + entry[1].toLowerCase());
      return;
    }
    const shared = /^\\/collections\\/shared\\/([a-f0-9]{32})$/.exec(route);
    if (shared) {
      location.replace(${JSON.stringify(publicSharedPath)} + "/" + shared[1]);
      return;
    }
    const open = publicRoutes[route];
    const destination = open === undefined ? route + (queryPattern.test(query) ? "?" + query : "") : withSlash(params.get("returnTo") ?? "");
    const [path] = destination.split("?", 1);
    const signIn = open === undefined ? "/dang-nhap" : open;
    const accepts = signIn === "/dang-nhap" || signIn === "/dang-ky";
    const known = routePattern.test(path) && (path === destination || queryPattern.test(destination.slice(path.length + 1)));
    // The sign-in page maps the route through its allowlist and skips the form for a signed-in visitor.
    location.replace(accepts && known ? signIn + "?" + new URLSearchParams({ returnTo: destination }) : open ?? "/");
  };
  forwardLegacyHash(location.hash);
  // Next hydration can clear the fragment before the queued hashchange runs.
  addEventListener("hashchange", ({ newURL }) => forwardLegacyHash(location.hash || new URL(newURL).hash));
})();`;
