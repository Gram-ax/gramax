import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { QuizAttemptData } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { useEffect, useState } from "react";

export type AttemptLoadState = { status: "loading" } | { status: "ready"; data: QuizAttemptData } | { status: "error" };

type AttemptLoad = Exclude<AttemptLoadState, { status: "loading" }> & { id: number };

export const useAttemptLoad = (id: number) => {
	const { getQuizDetailedUserAnswers } = useSettings();
	const [load, setLoad] = useState<AttemptLoad | null>(null);
	const [retry, setRetry] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: retry restarts the request; SettingsProvider recreates the getter on every render, so depending on it refetches
	useEffect(() => {
		let cancelled = false;
		getQuizDetailedUserAnswers(id).then(
			(data) => !cancelled && setLoad({ id, status: "ready", data }),
			() => !cancelled && setLoad({ id, status: "error" }),
		);
		return () => {
			cancelled = true;
		};
	}, [id, retry]);

	const reload = () => {
		setLoad(null);
		setRetry((prev) => prev + 1);
	};

	const state: AttemptLoadState = !load || load.id !== id ? { status: "loading" } : load;
	return { state, reload };
};
