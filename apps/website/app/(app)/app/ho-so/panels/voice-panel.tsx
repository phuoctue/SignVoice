"use client";
import { useT } from "../../../../../lib/i18n/client";


import { Volume2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../../../../../components/ui-app/button";
import { PreferencesFrame, Switch, usePreferences } from "../preferences";

function Slider({ label, suffix = "", value, disabled, save }: {
  label: string; suffix?: string; value: number; disabled: boolean; save: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <div className="account-slider">
    <div className="account-slider-head">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id} className="account-slider-value">{draft.toFixed(1)}{suffix}</output>
    </div>
    <input id={id} type="range" min={0.5} max={2} step={0.1} value={draft} disabled={disabled}
      onChange={(event) => setDraft(Number(event.currentTarget.value))}
      onPointerUp={() => draft !== value && save(draft)} onKeyUp={() => draft !== value && save(draft)} />
  </div>;
}

export function VoicePanel() {
  const t = useT("app");
  const state = usePreferences();
  const { data, saving, save } = state;
  const speech = typeof window !== "undefined" && "speechSynthesis" in window;
  function preview() {
    if (!data) return;
    const utterance = new SpeechSynthesisUtterance("Xin chào, chào mừng bạn đến với SignVoice");
    Object.assign(utterance, { lang: "vi-VN", rate: data.speed, pitch: data.pitch });
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }
  return <PreferencesFrame state={state}>
    {data && <>
      <Slider label={t("speechRate")} suffix="×" value={data.speed} disabled={saving} save={(speechSpeed) => void save({ speechSpeed })} />
      <Slider label={t("pitch")} value={data.pitch} disabled={saving} save={(speechPitch) => void save({ speechPitch })} />
      <div className="account-row-divider">
        <Switch id="auto-speak" label={t("automaticPlayback")} hint={t("readAloudWhenConfirmingASentence")} checked={data.autoSpeak} disabled={saving}
          change={(autoSpeak) => void save({ autoSpeak })} />
      </div>
      <Button type="button" className="account-full-btn" onClick={preview} disabled={!speech}>
        <Volume2 size={18} aria-hidden="true" />{t("previewVoice")}
      </Button>
      <p className="account-hint-note">{t("theVietnameseVoiceDependsOnYourBrowser")}</p>
    </>}
  </PreferencesFrame>;
}
