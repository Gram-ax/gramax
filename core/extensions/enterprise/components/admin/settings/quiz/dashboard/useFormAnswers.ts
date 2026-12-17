import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { toFormData } from "../analytics/formData";
import type { FormData } from "../analytics/types";

export type AnswersRange = { from?: Date; to?: Date };

type Load = { data: FormData | null; isLoading: boolean; error: unknown };

const withoutAnswers = (data: FormData | null): FormData | null => (data ? { ...data, answers: [] } : null);

export const useFormAnswers = (articleId: number, range: AnswersRange) => {
	const { gesUrl, getQuizFormAnswers } = useSettings();
	const [load, setLoad] = useState<Load>({ data: null, isLoading: true, error: null });
	const cancelRef = useRef(() => {});
	const fromMs = range.from?.getTime();
	const toMs = range.to?.getTime();

	const start = useCallback(
		(fresh: boolean) => {
			cancelRef.current();
			let cancelled = false;
			cancelRef.current = () => {
				cancelled = true;
			};
			setLoad((prev) => ({ ...prev, isLoading: true, error: null }));
			const key = `${gesUrl}:${articleId}:${fromMs ?? ""}:${toMs ?? ""}`;
			if (fresh) clientCache.clear(ClientCacheZone.QuizFormAnswers);
			clientCache
				.getOrCreate(ClientCacheZone.QuizFormAnswers, key, () =>
					getQuizFormAnswers(articleId, {
						from: fromMs === undefined ? undefined : new Date(fromMs),
						to: toMs === undefined ? undefined : new Date(toMs),
					}),
				)
				.then(
					(dto) => {
						if (cancelled) return;
						setLoad((prev) => ({
							data: dto.versions.length ? toFormData(articleId, dto) : withoutAnswers(prev.data),
							isLoading: false,
							error: null,
						}));
					},
					(error) => {
						if (!cancelled) setLoad((prev) => ({ ...prev, isLoading: false, error }));
					},
				);
		},
		[gesUrl, getQuizFormAnswers, articleId, fromMs, toMs],
	);

	useEffect(() => {
		start(false);
		return () => cancelRef.current();
	}, [start]);

	const reload = useCallback(() => start(true), [start]);

	return { ...load, reload };
};
