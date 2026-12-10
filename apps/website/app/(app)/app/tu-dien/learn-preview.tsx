"use client";

import { useLocale } from "next-intl";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { SignVideo } from "../../../../components/ui/sign-video";
import { LearningStudyMessages } from "../../../../components/learning-study-messages";
import { StudyEnglishMeaning, StudyVslNote } from "../../../../components/study-word-meaning";
import { useT } from "../../../../lib/i18n/client";
import { splitSource, usableDefinition } from "../../../../lib/learning-text";
import type { LibraryEntry } from "./library";
import { ModalDialog } from "./library-controls";
import { LearningPhoto } from "./learning-photo";

export { LearningPhoto } from "./learning-photo";

type PreviewProps = { word?: LibraryEntry; close: () => void };
type ContentProps = { word: LibraryEntry; showFallback?: boolean };

function WordPreviewDialog({ word, close }: PreviewProps) {
	const t = useT("learningStudy");
	return (
		<ModalDialog open={!!word} onClose={close} ariaLabel={word?.word ?? t("signAriaLabel")} panelClassName="learn-preview">
			{word && (
				<>
					<div className="learn-card-heading">
						<Button variant="ghost" aria-label={t("closeLabel")} onClick={close}>
							<MaterialIcon name="close" className="size-5" />
						</Button>
						<h2>{word.word}</h2>
					</div>
					<WordPreviewBody word={word} />
				</>
			)}
		</ModalDialog>
	);
}

export function WordPreview(props: PreviewProps) {
	return (
		<LearningStudyMessages>
			<WordPreviewDialog {...props} />
		</LearningStudyMessages>
	);
}

function WordPreviewBody({ word, showFallback = true }: ContentProps) {
	const t = useT("learningStudy");
	const locale = useLocale();
	const definition = usableDefinition(word.definition);
	const { note, source } = splitSource(word.notes);
	const vietnamese = locale === "en" ? "vi" : undefined;
	return (
		<>
			<StudyVslNote />
			{word.videoPath ? (
				<SignVideo src={word.videoPath} poster={word.posterPath} label={t("videoOfWord", { word: word.word })} />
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
			<StudyEnglishMeaning meaning={word.meaningEn} />
			{definition && (
				<>
					<h3>{t("meaningHeading")}</h3>
					<p lang={vietnamese}>{definition}</p>
				</>
			)}
			{word.usageExample && (
				<>
					<h3>{t("exampleHeading")}</h3>
					<p lang={vietnamese}>{word.usageExample}</p>
				</>
			)}
			{note && (
				<>
					<h3>{t("notesHeading")}</h3>
					<p lang={vietnamese}>{note}</p>
				</>
			)}
			{source && <p className="learn-preview-source">{source}</p>}
		</>
	);
}

export function WordPreviewContent(props: ContentProps) {
	return (
		<LearningStudyMessages>
			<WordPreviewBody {...props} />
		</LearningStudyMessages>
	);
}
