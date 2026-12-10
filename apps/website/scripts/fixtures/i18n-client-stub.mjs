// Vietnamese translator for fixture probes that load production components without the Next.js intl provider.
import admin from "../../messages/vi/admin.ts";
import app from "../../messages/vi/app.ts";
import learningStudy from "../../messages/vi/learningStudy.ts";

const catalogs = { admin, app, learningStudy };
const format = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
const translators = new Map();

// Stable identities, like next-intl, so hook dependency lists do not change between renders.
export const useT = (namespace) => {
	if (!translators.has(namespace)) {
		const t = (key, values) => format(catalogs[namespace][key] ?? key, values);
		t.rich = (key) => catalogs[namespace][key] ?? key;
		translators.set(namespace, t);
	}
	return translators.get(namespace);
};
