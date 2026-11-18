export const legacyRootScript = `(() => {
  const forwardLegacyHash = () => {
    if (location.pathname === "/" && /^#(?:\\/(?![\\/\\\\])|SS?\\d{2}(?:[/?]|$))/.test(location.hash)) {
      location.replace("/legacy-web" + location.hash);
    }
  };
  forwardLegacyHash();
  addEventListener("hashchange", forwardLegacyHash);
})();`;
