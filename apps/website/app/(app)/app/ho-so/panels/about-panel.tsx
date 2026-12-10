"use client";
import { useT } from "../../../../../lib/i18n/client";


import { FileText, Shield } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { privacyPath } from "../../../../../lib/app-routes";
import { ModalDialog } from "../../tu-dien/library-controls";
import { AccountTile } from "../account-ui";

const from = encodeURIComponent("/app/ho-so?muc=thong-tin");

export function AboutPanel() {
  const t = useT("app");
  const [terms, setTerms] = useState(false);
  return <div className="account-prefs">
    <div className="account-about-head">
      <span className="account-tile-icon"><MaterialIcon name="sign_language" className="size-7" /></span>
      <div>
        <strong>SignVoice</strong>
        <p>{t("version100")}</p>
      </div>
    </div>
    <p className="account-about-desc">
      {t("supportingTwoWayCommunicationInVietnameseSign")}
    </p>
    <div className="account-tile-stack">
      <AccountTile href={`${privacyPath}?from=${from}`} label={t("privacyPolicy")} icon={Shield} />
      <AccountTile onClick={() => setTerms(true)} label={t("termsOfUse")} icon={FileText} />
    </div>
    {terms && <ModalDialog open ariaLabel={t("termsOfUse")} onClose={() => setTerms(false)} panelClassName="learn-goal-form account-confirm">
      <h2>{t("termsOfUse")}</h2>
      <p>{t("signVoiceSupportsCommunicationAndSignLanguageReference")}</p>
      <div className="learn-dialog-actions"><Button type="button" onClick={() => setTerms(false)}>{t("close")}</Button></div>
    </ModalDialog>}
  </div>;
}
