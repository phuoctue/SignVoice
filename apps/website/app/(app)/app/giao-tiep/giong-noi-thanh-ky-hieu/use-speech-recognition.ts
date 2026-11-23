import { useCallback, useEffect, useRef, useState } from "react";
import { mergeSpeech, type SpeechFailure, speechFailure } from "../../../../../lib/speech-input";

type Recognition = {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
	onerror: ((event: { error: string }) => void) | null;
	onend: (() => void) | null;
	start(): void;
	stop(): void;
	abort(): void;
};
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | undefined {
	const scope = window as unknown as {
		SpeechRecognition?: RecognitionConstructor;
		webkitSpeechRecognition?: RecognitionConstructor;
	};
	return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

// Audio stays inside the browser's recognizer; only the recognized text reaches our code.
export function useSpeechRecognition(onText: (text: string) => void) {
	const [supported, setSupported] = useState<boolean | undefined>();
	const [listening, setListening] = useState(false);
	const [failure, setFailure] = useState<SpeechFailure | undefined>();
	const recognition = useRef<Recognition | null>(null);
	const emit = useRef(onText);
	emit.current = onText;

	const release = useCallback(() => {
		const current = recognition.current;
		recognition.current = null;
		if (!current) return;
		current.onresult = current.onerror = current.onend = null;
		current.abort();
	}, []);

	useEffect(() => {
		setSupported(Boolean(recognitionConstructor()));
		window.addEventListener("pagehide", release);
		return () => {
			window.removeEventListener("pagehide", release);
			release();
		};
	}, [release]);

	const start = useCallback(
		(base: string) => {
			const Recognizer = recognitionConstructor();
			if (!Recognizer) return;
			release();
			const next = new Recognizer();
			next.lang = "vi-VN";
			next.continuous = true;
			next.interimResults = true;
			next.onresult = (event) => {
				let heard = "";
				for (const result of Array.from(event.results)) heard += result[0]?.transcript ?? "";
				emit.current(mergeSpeech(base, heard));
			};
			next.onerror = (event) => {
				const found = speechFailure(event.error);
				if (found) setFailure(found);
			};
			next.onend = () => {
				if (recognition.current === next) recognition.current = null;
				setListening(false);
			};
			recognition.current = next;
			setFailure(undefined);
			try {
				next.start();
				setListening(true);
			} catch {
				recognition.current = null;
				setFailure("other");
			}
		},
		[release],
	);

	const stop = useCallback(() => recognition.current?.stop(), []);
	return { supported, listening, failure, start, stop };
}
