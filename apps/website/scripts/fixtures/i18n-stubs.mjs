// Resolver shortcuts shared by the fixture probes for the i18n modules production components now import.
const data = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
const clientUrl = new URL("./i18n-client-stub.mjs", import.meta.url).href;
const components = "StudyWordMeaning StudyEnglishMeaning StudyVslNote CameraPracticeLoading ReviewWordMeaning";

export function i18nResolve(specifier) {
	if (specifier.endsWith("/i18n/client")) return { url: clientUrl, shortCircuit: true };
	if (specifier.endsWith("/i18n/study-label")) return { url: data("const label=(text)=>text;export const useStudyLabel=()=>label;"), shortCircuit: true };
	if (specifier.endsWith("/learning-study-messages")) return { url: data("export const LearningStudyMessages=({children})=>children;"), shortCircuit: true };
	if (specifier === "next-intl") return { url: data("export const useLocale=()=>'vi';"), shortCircuit: true };
	for (const name of ["study-word-meaning", "camera-practice-loading", "review-word-meaning"]) {
		if (specifier.endsWith(`/${name}`)) {
			return { url: data(components.split(" ").map((n) => `export const ${n}=${JSON.stringify(n)};`).join("")), shortCircuit: true };
		}
	}
	return undefined;
}
