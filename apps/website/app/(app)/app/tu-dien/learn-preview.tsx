"use client";

import { useState } from "react";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { SignVideo } from "../../../../components/ui/sign-video";
import type { LibraryEntry } from "./library";
import { ModalDialog } from "./library-controls";

export function LearningPhoto({ src, word, cover = false }: { src?: string; word: string; cover?: boolean }) {
  const [failedSource, setFailedSource] = useState<string>();
  return <span className={cover ? "learn-topic-cover" : "learn-word-photo"}>
    {src && src !== failedSource ? (
      // biome-ignore lint/performance/noImgElement: Express serves the decoded managed media.
      <img src={src} alt={`Ký hiệu ${word}`} onError={() => setFailedSource(src)} />
    ) : <MaterialIcon name="sign_language" className="size-9" />}
  </span>;
}

export function WordPreview({ word, close }: { word?: LibraryEntry; close: () => void }) {
  return <ModalDialog open={!!word} onClose={close} ariaLabel={word?.word ?? "Ký hiệu"} panelClassName="learn-preview">
    {word && <>
      <div className="learn-card-heading">
        <Button variant="ghost" aria-label="Đóng" onClick={close}><MaterialIcon name="close" className="size-5" /></Button>
        <h2>{word.word}</h2>
      </div>
      <WordPreviewContent word={word} />
    </>}
  </ModalDialog>;
}

export function WordPreviewContent({ word, showFallback = true }: { word: LibraryEntry; showFallback?: boolean }) {
  return <>
    {word.videoPath ? <SignVideo src={word.videoPath} poster={word.posterPath} label={`Video ${word.word}`} />
      : showFallback && <LearningPhoto src={word.posterPath ?? word.imagePaths[0]} word={word.word} cover />}
    {!!word.imagePaths.length && <div className="learn-preview-photos">{word.imagePaths.map((src) =>
      <LearningPhoto key={src} src={src} word={word.word} />,
    )}</div>}
    {word.definition && <><h3>Nghĩa</h3><p>{word.definition}</p></>}
    {word.usageExample && <><h3>Ví dụ</h3><p>{word.usageExample}</p></>}
    {word.notes && <><h3>Ghi chú</h3><p>{word.notes}</p></>}
  </>;
}
