"use client";

import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { SignVideo } from "../../../../components/ui/sign-video";
import { splitSource, usableDefinition } from "../../../../lib/learning-text";
import type { LibraryEntry } from "./library";
import { ModalDialog } from "./library-controls";
import { LearningPhoto } from "./learning-photo";

export { LearningPhoto } from "./learning-photo";

export function WordPreview({ word, close }: { word?: LibraryEntry; close: () => void }) {
	return (
		<ModalDialog open={!!word} onClose={close} ariaLabel={word?.word ?? "Ký hiệu"} panelClassName="learn-preview">
			{word && (
				<>
					<div className="learn-card-heading">
						<Button variant="ghost" aria-label="Đóng" onClick={close}>
							<MaterialIcon name="close" className="size-5" />
						</Button>
						<h2>{word.word}</h2>
					</div>
					<WordPreviewContent word={word} />
				</>
			)}
		</ModalDialog>
	);
}

export function WordPreviewContent({ word, showFallback = true }: { word: LibraryEntry; showFallback?: boolean }) {
	const definition = usableDefinition(word.definition);
	const { note, source } = splitSource(word.notes);
	return (
		<>
			{word.videoPath ? (
				<SignVideo src={word.videoPath} poster={word.posterPath} label={`Video ${word.word}`} />
			) : (
				showFallback && <LearningPhoto src={word.posterPath ?? word.imagePaths[0]} word={word.word} cover />
			)}
			{!!word.imagePaths.length && (
				<div className="learn-preview-photos">
					{word.imagePaths.map((src) => (
						<LearningPhoto key={src} src={src} word={word.word} />
					))}
				</div>
			)}
			{definition && (
				<>
					<h3>Nghĩa</h3>
					<p>{definition}</p>
				</>
			)}
			{word.usageExample && (
				<>
					<h3>Ví dụ</h3>
					<p>{word.usageExample}</p>
				</>
			)}
			{note && (
				<>
					<h3>Ghi chú</h3>
					<p>{note}</p>
				</>
			)}
			{source && <p className="learn-preview-source">{source}</p>}
		</>
	);
}
