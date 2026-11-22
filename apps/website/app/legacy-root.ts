import { oauthReturnKey } from "../lib/auth-rules.ts";

export const legacyRootScript = `(() => {
  const forwardLegacyHash = () => {
    if (location.pathname === "/" && /^#(?:\\/(?![\\/\\\\])|SS?\\d{2}(?:[/?]|$))/.test(location.hash)) {
      const [route, params] = location.hash.split("?", 2);
      if (route === "#/oauth-complete") {
        let returnTo = null;
        try { returnTo = sessionStorage.getItem(${JSON.stringify(oauthReturnKey)}); } catch {}
        if (returnTo !== null) {
          const query = new URLSearchParams({ oauth: new URLSearchParams(params).get("error") ?? "" });
          if (returnTo) query.set("returnTo", returnTo);
          location.replace("/dang-nhap?" + query);
          return;
        }
      }
      location.replace("/legacy-web" + location.hash);
    }
  };
  forwardLegacyHash();
  addEventListener("hashchange", forwardLegacyHash);
})();`;
