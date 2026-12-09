/** Serve stored sign media from the current app origin, regardless of import host. */
export function normalizePreviewMediaUrl(raw: unknown): string {
	if (typeof raw !== "string") return "";
	const value = raw.trim();
	if (!value || /[\s"'<>\\\p{Cc}]/u.test(value)) return "";
	// Check the original path: URL parsing removes literal and encoded dot segments.
	const path = value.replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/, 1)[0];
	if (/(?:\.\.|%2e|%2f|%5c|%25)/i.test(path)) return "";
	if (value.startsWith("/sign-media/")) return path.length > "/sign-media/".length ? value : "";
	try {
		const url = new URL(value);
		if (!["http:", "https:"].includes(url.protocol) || !url.hostname) return "";
		if (url.pathname === "/sign-media/") return "";
		return url.pathname.startsWith("/sign-media/")
			? `${url.pathname}${url.search}${url.hash}`
			: value;
	} catch {
		return "";
	}
}
