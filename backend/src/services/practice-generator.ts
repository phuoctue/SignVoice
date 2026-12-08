/** Pure port of the website generator. Keep seed and choice behavior aligned during client migration. */
export interface PracticeWord { id: string; word: string; videoPath?: string; aliases?: readonly string[]; stage: string }
export type PracticeDirection = 'WORD_TO_VIDEO' | 'VIDEO_TO_MEANING';
export interface PracticeQuestion { target: PracticeWord; choices: PracticeWord[]; direction: PracticeDirection; correctIndex: number }

function hashSeed(value: string) {
	let hash = 2166136261;
	for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
	return hash >>> 0;
}

function seededRandom(seed: number) {
	let state = seed >>> 0;
	return () => {
		state += 0x6d2b79f5;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffle<T>(values: readonly T[], random: () => number): T[] {
	const result = [...values];
	for (let index = result.length - 1; index > 0; index -= 1) {
		const other = Math.floor(random() * (index + 1));
		[result[index], result[other]] = [result[other], result[index]];
	}
	return result;
}

function normalizeWord(value: string) {
	return value.normalize("NFC").toLocaleLowerCase("vi").replace(/[_\s]+/gu, " ").trim();
}

function practiceLabels(word: PracticeWord) {
	return [word.word, ...(word.aliases ?? [])].map(normalizeWord).filter(Boolean);
}

function pickDistractors(candidates: readonly PracticeWord[], target: PracticeWord, budget: {remaining: number}): PracticeWord[] | undefined {
	// shortcut: search only 64 candidates/2048 checks per question; widen only after profiling bounded requests.
	const pool = candidates.slice(0, 64).map(word => ({word, labels: practiceLabels(word)}));
	const used = [{word: target, labels: practiceLabels(target)}];
	const selected: number[] = [];
	let index = 0, checks = 0;
	while (checks < 2048 && budget.remaining > 0) {
		if (index >= pool.length) {
			if (!selected.length) break;
			index = selected.pop()! + 1;
			used.pop();
			continue;
		}
		checks += 1;
		budget.remaining -= 1;
		const candidate = pool[index];
		if (used.every(other => other.word.videoPath !== candidate.word.videoPath &&
			!candidate.labels.some(label => other.labels.includes(label)))) {
			used.push(candidate);
			selected.push(index);
			if (used.length === 4) return used.slice(1).map(item => item.word);
		}
		index += 1;
	}
	return undefined;
}

function distractorRank(target: PracticeWord, candidate: PracticeWord) {
	const left = normalizeWord(target.word);
	const right = normalizeWord(candidate.word);
	const firstTokenMatch = left.split(/\s+/u)[0] === right.split(/\s+/u)[0];
	return Number(firstTokenMatch) * 100 - Math.abs(left.length - right.length);
}

function rankedShuffle(target: PracticeWord, candidates: readonly PracticeWord[], random: () => number) {
	const groups = new Map<number, PracticeWord[]>();
	for (const candidate of candidates) {
		const rank = distractorRank(target, candidate);
		groups.set(rank, [...(groups.get(rank) ?? []), candidate]);
	}
	return [...groups.keys()].sort((a, b) => b - a).flatMap((rank) => shuffle(groups.get(rank) ?? [], random));
}

/** Build a deterministic, full-coverage set; callers provide their user/date/topic/page seed. */
export function generatePracticeQuestions(
	pageWords: readonly PracticeWord[],
	seed: string,
	previousWords: readonly PracticeWord[] = [],
	priorIncorrectIds: readonly string[] = [],
): PracticeQuestion[] {
	const targets = pageWords.filter((word) => word.videoPath);
	const byId = new Map([...previousWords, ...pageWords].filter((word) => word.videoPath).map((word) => [word.id, word]));
	const allCandidates = [...byId.values()];
	if (new Set(allCandidates.map((word) => word.videoPath)).size < 4) return [];
	const random = seededRandom(hashSeed(seed));
	const pageIds = new Set(pageWords.map(({ id }) => id));
	const missedIds = new Set(priorIncorrectIds);
	const missedReview =
		missedIds.size > 0
			? shuffle(
					allCandidates.filter((word) => !pageIds.has(word.id) && missedIds.has(word.id)),
					random,
				)
			: [];
	const rememberedReview = shuffle(
		allCandidates.filter((word) => word.stage !== "LEARNING" && !pageIds.has(word.id) && !missedIds.has(word.id)),
		random,
	);
	const reviewTargets = [...missedReview, ...rememberedReview].slice(0, 3);
	const pageTargets =
		missedIds.size > 0
			? [
					...shuffle(
						targets.filter((word) => missedIds.has(word.id)),
						random,
					),
					...shuffle(
						targets.filter((word) => !missedIds.has(word.id)),
						random,
					),
				]
			: shuffle(targets, random);
	const scheduled: PracticeWord[] = [];
	for (let index = 0; index < pageTargets.length; index += 1) {
		scheduled.push(pageTargets[index]);
		if (reviewTargets[index]) scheduled.push(reviewTargets[index]);
	}
	scheduled.push(...reviewTargets.slice(pageTargets.length));
	const questions: PracticeQuestion[] = [];
	const searchBudget = {remaining: 8192}; // Bound total search work across all scheduled targets, preserving seeded determinism.
	for (const target of scheduled) {
		if (searchBudget.remaining <= 0) break;
		const preferred = rankedShuffle(target, allCandidates.filter((candidate) => pageIds.has(candidate.id)), random);
		const mixed = rankedShuffle(target, allCandidates.filter((candidate) => !pageIds.has(candidate.id)), random);
		const distractors = pickDistractors([...preferred, ...mixed], target, searchBudget);
		if (!distractors) continue;
		const choices = shuffle([target, ...distractors], random);
		const sharedVideo = allCandidates.some((candidate) => candidate.id !== target.id && candidate.videoPath === target.videoPath);
		questions.push({
			target,
			choices,
			direction: questions.length % 2 === 0 || sharedVideo ? "WORD_TO_VIDEO" : "VIDEO_TO_MEANING",
			correctIndex: choices.findIndex((choice) => choice.id === target.id),
		});
	}
	return questions.some(({ target }) => pageIds.has(target.id)) ? questions : [];
}
