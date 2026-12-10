import { useT } from "../../../../lib/i18n/client";
import { Camera, Mic } from "lucide-react";
import { AppLink } from "../../../../components/app-link";
import { signToSpeechPath, speechToSignPath } from "../../../../lib/app-routes";
import "./giao-tiep.css";

export function CommunicateHeader({ mode }: { mode: "camera" | "micro" }) {
  const c = useT("communication");
const modes = [
  {
    id: "camera",
    href: signToSpeechPath,
    icon: Camera,
    title: c("signSpeech"),
    ariaLabel: c("signSpeechRecognizeSignsWithTheCamera"),
    text: c("recognizeSignsWithTheCamera"),
    testId: "communicate-card-sign-to-speech",
  },
  {
    id: "micro",
    href: speechToSignPath,
    icon: Mic,
    title: c("speechSign"),
    ariaLabel: c("speechSignSpeakIntoTheMicrophoneOrTypeText"),
    text: c("speakIntoTheMicrophoneOrTypeText"),
    testId: "communicate-card-speech-to-sign",
  },
] as const;


  return <>
    <div className="comm-intro">
      <h1>{c("twoWayCommunication")}</h1>
      <p>{c("switchBetweenCameraSignRecognitionAndSpeechOrText")}</p>
    </div>
    <nav className="comm-modes" aria-label={c("communicationModes")}>
      {modes.map(({ id, href, icon: Icon, title, ariaLabel, text, testId }) => {
        const selected = id === mode;
        return <AppLink key={id} href={href} className="comm-mode" data-mode={id} data-testid={testId} aria-label={selected ? c("selected", { label: ariaLabel }) : ariaLabel} aria-current={selected ? "true" : undefined}
          onClick={(event) => {
            // The selected card is already on screen; a new tab still opens it.
            if (selected && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}>
          <span className="comm-mode-icon"><Icon size={22} aria-hidden="true" /></span>
          <span className="comm-mode-text"><strong>{title}</strong>{" "}<small>{text}</small></span>
          {selected && <>{" "}<span className="comm-mode-selected">{c("selected2")}</span></>}
        </AppLink>;
      })}
    </nav>
  </>;
}
