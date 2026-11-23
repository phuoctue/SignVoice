"use client";

import { useEffect, useState } from "react";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { PreferencesFrame, Switch, usePreferences } from "../preferences";

function Slider({ label, value, disabled, save }: { label: string; value: number; disabled: boolean; save: (value: number) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <label className="account-slider">{label}: {draft.toFixed(1)}
    <input type="range" min={0.5} max={2} step={0.1} value={draft} disabled={disabled}
      onChange={(event) => setDraft(Number(event.currentTarget.value))}
      onPointerUp={() => draft !== value && save(draft)} onKeyUp={() => draft !== value && save(draft)} />
  </label>;
}

export default function VoiceSettingsPage() {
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
    <AppHeaderContent title="Cài đặt giọng nói" />
    {data && <>
      <Slider label="Tốc độ đọc" value={data.speed} disabled={saving} save={(speechSpeed) => void save({ speechSpeed })} />
      <Slider label="Cao độ" value={data.pitch} disabled={saving} save={(speechPitch) => void save({ speechPitch })} />
      <Switch id="auto-speak" label="Tự động phát" hint="Mở trình phát khi xác nhận câu" checked={data.autoSpeak} disabled={saving}
        change={(autoSpeak) => void save({ autoSpeak })} />
      <Button type="button" onClick={preview} disabled={!speech}>Nghe thử giọng đọc</Button>
      <p className="account-notice">Giọng tiếng Việt phụ thuộc trình duyệt hoặc thiết bị.</p>
    </>}
  </PreferencesFrame>;
}
