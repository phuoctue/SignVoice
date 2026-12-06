const INTERNAL_APP_PREFIX = "/app/";
const URL_SCHEME = /[a-z][a-z\d+.-]*:/i;
const PARSE_BASE = "https://signvoice.invalid";

export const defaultDictionaryBackPath = "/app/tu-dien";

function hasControlChar(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 0x1f || code === 0x7f) return true;
	}
	return false;
}

/**
 * Validates an internal `?from=` return target for authenticated `/app/*` pages.
 * Only accepts paths starting with `/app/` with no `//`, backslash, control chars,
 * path traversal outside `/app/`, or URL scheme (anti-open-redirect).
 */
export function safeFromPath(raw: string | null | undefined): string | null {
	if (typeof raw !== "string") return null;
	if (!raw || hasControlChar(raw)) return null;
	if (!raw.startsWith(INTERNAL_APP_PREFIX)) return null;
	if (raw.includes("\\") || raw.includes("//")) return null;
	if (URL_SCHEME.test(raw)) return null;

	try {
		const parsed = new URL(raw, PARSE_BASE);
		if (parsed.origin !== PARSE_BASE) return null;
		if (!parsed.pathname.startsWith(INTERNAL_APP_PREFIX)) return null;
		if (parsed.pathname.includes("//")) return null;
		return `${parsed.pathname}${parsed.search}${parsed.hash}`;
	} catch {
		return null;
	}
}

export function backLabelForPath(path: string | null): string {
	if (!path) return "Học tập";
	if (/^\/app\/tu-dien\/kham-pha(?:[?#]|$)/.test(path)) return "Từ điển";
	if (path === "/app/giao-tiep" || path.startsWith("/app/giao-tiep/")) {
		return "Giao tiếp";
	}
	if (path === "/app/hoi-thoai" || path.startsWith("/app/hoi-thoai/")) {
		return "Hội thoại";
	}
	if (path === "/app/tu-dien/yeu-thich") {
		return "Yêu thích";
	}
	if (
		path === "/app/tu-dien/bo-suu-tap" ||
		path.startsWith("/app/tu-dien/bo-suu-tap/")
	) {
		return "Bộ sưu tập";
	}
	return "Học tập";
}

export function isSameOriginUrl(url: string | null | undefined, origin: string): boolean {
	if (!url || !origin) return false;
	try {
		return new URL(url).origin === origin;
	} catch {
		return false;
	}
}

type BrowserNavigationApi = {
	currentEntry?: { index?: number } | null;
	entries?: () => ReadonlyArray<{ url?: string | null }>;
};

export function hasSameOriginHistory(): boolean {
	if (typeof window === "undefined") return false;
	const { origin } = window.location;
	const nav = (window as unknown as { navigation?: BrowserNavigationApi }).navigation;
	if (nav?.entries && typeof nav.currentEntry?.index === "number") {
		const prevIndex = nav.currentEntry.index - 1;
		if (prevIndex < 0) return false;
		const prevUrl = nav.entries()[prevIndex]?.url;
		return isSameOriginUrl(prevUrl, origin);
	}
	if (window.history.length <= 1) return false;
	return isSameOriginUrl(document.referrer, origin);
}
