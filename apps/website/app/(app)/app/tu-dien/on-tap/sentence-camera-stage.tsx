"use client";

import { AlertCircle, ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { LearningStudyMessages } from "../../../../../components/learning-study-messages";
import { Button } from "../../../../../components/ui-app/button";
import { SignVideo } from "../../../../../components/ui/sign-video";
import type { CameraPolicy } from "../../../../../lib/camera-practice-api";
import { useT } from "../../../../../lib/i18n/client";
import { CameraRecallCard, type CameraRecallScoredInfo } from "./camera-recall-card";
import {
	isSentenceSequencePassed,
	type SentenceSequenceState,
} from "./camera-review-model";
import "./camera-review.css";

export type SentenceCameraStageProps = {
	state: SentenceSequenceState;
	sentenceIndex: number;
	totalSentences: number;
	policy?: CameraPolicy;
	nextLabel?: string;
	saving?: boolean;
	saveError?: string;
	onRetrySave?: () => void;
	onWordScored: (wordEntryId: string, info: CameraRecallScoredInfo, wordTopicId?: string) => void;
	onSelectWordForRetry: (chipIndex: number) => void;
	onAdvanceSentence: () => void;
};

function SentenceCameraStageInner({
	state,
	sentenceIndex,
	totalSentences,
	policy,
	nextLabel,
	saving = false,
	saveError = "",
	onRetrySave,
	onWordScored,
	onSelectWordForRetry,
	onAdvanceSentence,
}: SentenceCameraStageProps) {
	const t = useT("learningStudy");
	const activeChip = state.chips[state.activeIndex];
	const activeCardKey = activeChip
		? `${state.unitId}:${state.activeIndex}:${activeChip.entryId}`
		: `${state.unitId}:whole`;
	const [pending, setPending] = useState<{
		cardKey: string;
		entryId: string;
		topicId: string;
		info: CameraRecallScoredInfo;
	} | null>(null);
	const currentPending = pending?.cardKey === activeCardKey ? pending : null;
	const passedCount = state.chips.filter((c) => c.status === "passed").length;
	const allPassed = isSentenceSequencePassed(state);

	function handleWordResult(entryId: string, wordTopicId: string, info: CameraRecallScoredInfo) {
		// Self-check already revealed the reference video before tapping Đúng / Chưa đúng, so advance right away.
		if (info.outcome.mode === "self_check") {
			setPending(null);
			onWordScored(entryId, info, wordTopicId);
			return;
		}
		// Camera-scored word stays visible so the learner can inspect score + compare against reference video.
		setPending({ cardKey: activeCardKey, entryId, topicId: wordTopicId, info });
	}

	function handleContinueAfterWord() {
		if (!currentPending) return;
		const { entryId, topicId, info } = currentPending;
		setPending(null);
		onWordScored(entryId, info, topicId);
	}

	return (
		<div className="cr-shell" data-testid="sentence-camera-stage">
			<section className="sr-sentence-banner" aria-label={t("srSignWordsInOrder")}>
				<div className="sr-sentence-head">
					<span className="cr-prompt-kicker">
						{t("srSentenceCounter", { current: sentenceIndex + 1, total: totalSentences })}
					</span>
					{state.chips.length > 0 && (
						<span className="cr-prompt-kicker">
							{t("srWordCounter", {
								current: Math.min(state.activeIndex + 1, state.chips.length),
								total: state.chips.length,
							})}
						</span>
					)}
				</div>

				<h2 className="sr-sentence-text" lang="vi" data-testid="sentence-camera-text">
					{state.sentenceText}
				</h2>

				{state.chips.length > 0 && (
					<>
						<p className="cr-prompt-kicker">
							{state.orderApproved ? t("srSignWordsInOrder") : t("srOrderProvisionalNote")}
						</p>
						<ol
							className="sr-word-chips"
							aria-label={t("srSentenceChipsAria")}
							data-testid="sentence-word-chips"
						>
							{state.chips.map((chip, idx) => {
								const liveStatus =
									idx === state.activeIndex && currentPending
										? currentPending.info.outcome.passed
											? "passed"
											: "failed"
										: chip.status;
								const canRetry =
									!saving &&
									!state.submitted &&
									(chip.status === "failed" || (state.completed && chip.status !== "active"));
								const statusLabel =
									liveStatus === "passed"
										? t("srChipPassed")
										: liveStatus === "failed"
											? t("srChipFailed")
											: liveStatus === "active"
												? t("srChipActive")
												: t("srChipPending");
								return (
									<li key={chip.chipKey}>
										<button
											type="button"
											className="sr-word-chip"
											data-status={liveStatus}
											data-testid={`sentence-chip-${idx}`}
											disabled={!canRetry}
											aria-current={chip.status === "active" ? "step" : undefined}
											onClick={() => {
												if (canRetry) {
													if (currentPending) {
														const flushed = currentPending;
														setPending(null);
														onWordScored(flushed.entryId, flushed.info, flushed.topicId);
													}
													onSelectWordForRetry(idx);
												}
											}}
										>
											<span className="sr-chip-index" aria-hidden="true">
												{idx + 1}
											</span>
											<span lang="vi">{chip.word}</span>
											{liveStatus === "passed" && <CheckCircle2 size={14} aria-hidden="true" />}
											{liveStatus === "failed" && <RotateCcw size={13} aria-hidden="true" />}
											<span className="sr-only"> ({statusLabel})</span>
										</button>
									</li>
								);
							})}
						</ol>
					</>
				)}
			</section>

			{/* Active word in the ordered sentence sequence */}
			{!state.completed && state.chips.length > 0 && activeChip && (
				<CameraRecallCard
					key={activeCardKey}
					entryId={activeChip.entryId}
					word={activeChip.word}
					meaning={activeChip.definition}
					promptLabel={t("srWordCounter", {
						current: state.activeIndex + 1,
						total: state.chips.length,
					})}
					sampleVideoUrl={activeChip.videoPath}
					samplePosterUrl={activeChip.posterPath}
					signTemplate={activeChip.signTemplate}
					cameraExempt={activeChip.cameraExempt}
					policy={policy}
					forceSelfCheckReason={!state.orderApproved ? "order_not_approved" : undefined}
					onResult={(info) => handleWordResult(activeChip.entryId, activeChip.topicId, info)}
					onContinue={currentPending ? handleContinueAfterWord : undefined}
				/>
			)}

			{/* Fallback when sentence unit has no constituent words exposed: whole-sentence self-check */}
			{!state.completed && state.chips.length === 0 && (
				<CameraRecallCard
					key={`${state.unitId}:whole`}
					entryId={state.unitId}
					word={state.sentenceText}
					promptLabel={t("srWholeSentencePrompt")}
					sampleVideoUrl={state.videoUrl}
					signTemplate={null}
					policy={policy}
					onResult={(info) => handleWordResult(state.unitId, state.topicId, info)}
					onContinue={currentPending ? handleContinueAfterWord : undefined}
				/>
			)}

			{/* Completed sentence overall feedback + optional sentence video */}
			{state.completed && (
				<section className="cr-camera-card" data-testid="sentence-camera-result">
					<div
						className="cr-result-banner"
						data-tone={allPassed ? "pass" : "retry"}
						role="status"
					>
						<span className="cr-result-title">
							{allPassed ? (
								<CheckCircle2 size={20} aria-hidden="true" />
							) : (
								<RotateCcw size={19} aria-hidden="true" />
							)}
							{t("srSentenceResultTitle", {
								current: sentenceIndex + 1,
								total: totalSentences,
							})}
						</span>
					</div>

					{state.chips.length > 0 && (
						<p>
							{allPassed
								? t("srSentencePassedAll", { total: state.chips.length })
								: t("srSentencePartial", { passed: passedCount, total: state.chips.length })}
						</p>
					)}

					{state.videoUrl && (
						<div className="cr-reference-box">
							<h3>{t("srSentenceVideoTitle")}</h3>
							<SignVideo
								key={`sv-${state.unitId}`}
								src={state.videoUrl}
								label={state.sentenceText}
								maskAnswer={false}
							/>
						</div>
					)}

					{saving && (
						<p className="cr-prompt-kicker" role="status" data-testid="sentence-camera-saving">
							{t("srSavingResult")}
						</p>
					)}

					{saveError && (
						<div className="cr-fallback-banner" role="alert" data-testid="sentence-camera-save-error">
							<AlertCircle size={17} aria-hidden="true" />
							<span>{saveError}</span>
						</div>
					)}

					<div className="cr-actions">
						{saveError && onRetrySave && (
							<Button
								type="button"
								variant="outline"
								disabled={saving}
								onClick={onRetrySave}
								data-testid="sentence-camera-retry-save-btn"
							>
								<RotateCcw size={16} aria-hidden="true" />
								{t("srRetrySave")}
							</Button>
						)}
						<Button
							type="button"
							disabled={saving}
							onClick={onAdvanceSentence}
							data-testid="sentence-camera-next-btn"
						>
							{nextLabel ??
								(sentenceIndex + 1 < totalSentences ? t("srNextSentence") : t("srSeeSummary"))}
							<ArrowRight size={17} aria-hidden="true" />
						</Button>
					</div>
				</section>
			)}
		</div>
	);
}

export function SentenceCameraStage(props: SentenceCameraStageProps) {
	return (
		<LearningStudyMessages>
			<SentenceCameraStageInner {...props} />
		</LearningStudyMessages>
	);
}
