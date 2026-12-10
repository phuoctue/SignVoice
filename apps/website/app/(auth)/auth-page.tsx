import type { Metadata } from "next";
import { AuthShell } from "../../components/auth-shell";
import { authNotice, type AuthMode, safeReturn } from "../../lib/auth-rules";
import { getLocale, getT } from "../../lib/i18n/server";

export type AuthPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type AuthMetaMode = AuthMode | "reset";

const metaKeys = {
  login: ["metaLoginTitle", "metaLoginDescription"],
  register: ["metaRegisterTitle", "metaRegisterDescription"],
  forgot: ["metaForgotTitle", "metaForgotDescription"],
  reset: ["metaResetTitle", "metaResetDescription"],
} as const;

export async function authMetadata(mode: AuthMetaMode): Promise<Metadata> {
  const t = await getT("auth");
  const [titleKey, descriptionKey] = metaKeys[mode];
  return {
    title: `${t(titleKey)} | SignVoice`,
    description: t(descriptionKey),
    robots: { index: false, follow: false },
  };
}

export async function renderAuthPage(mode: AuthMode, { searchParams }: AuthPageProps) {
  const [params, locale] = await Promise.all([searchParams, getLocale()]);
  const returnTo = safeReturn(params.returnTo);
  const oauthResult = mode === "login" && typeof params.oauth === "string" ? params.oauth : undefined;
  return <AuthShell initialMode={mode} returnTo={returnTo} oauthResult={oauthResult}
    initialNotice={mode === "login" ? authNotice(params.reason, locale) : undefined} />;
}
