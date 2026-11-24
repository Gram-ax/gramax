import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import type { HealthcheckResult } from "@ext/healthcheck/logic/errorCheckLevels";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ArticleProblems, groupProblemsByFile } from "./articleCheck";

/** A check that fails or takes longer does not hold publishing; the server still checks titles. */
export const ARTICLE_CHECK_TIMEOUT_MS = 10_000;
/** Saves come in bursts: one check after the last of them. */
export const ARTICLE_RECHECK_DELAY_MS = 500;
/**
 * Above this many changed articles (a catalog reformat, a new language) every save would re-check them
 * all: then the panel checks on opening and on the click only.
 */
export const ARTICLE_AUTO_RECHECK_LIMIT = 50;

/** `checking` until the first answer of each opening: a re-check keeps showing the last result. */
export type ArticleCheckState = "checking" | "done" | "failed";

export interface PublishArticleCheck {
	state: ArticleCheckState;
	problems: ArticleProblems;
	/** Saves the open article, checks again and resolves with the problems; `null` when the check failed. */
	checkNow: () => Promise<ArticleProblems | null>;
}

const noProblems: ArticleProblems = new Map();

const fetchProblems = async (url: Url, filePaths: string[], signal: AbortSignal): Promise<ArticleProblems> => {
	const res = await FetchService.fetch<HealthcheckResult>(
		url,
		JSON.stringify({ filePaths }),
		MimeTypes.json,
		Method.POST,
		false,
		undefined,
		signal,
	);
	if (!res?.ok) throw new Error("healthcheck failed");
	const { errors, levels } = await res.json();
	return groupProblemsByFile(errors, levels);
};

type UsePublishArticleCheckProps = {
	isOpen: boolean;
	/** The change list has arrived: a check before it would look at no articles at all. */
	isReady: boolean;
	filePaths: string[];
};

const usePublishArticleCheck = ({ isOpen, isReady, filePaths }: UsePublishArticleCheckProps): PublishArticleCheck => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const filePathsRef = useRef(filePaths);
	filePathsRef.current = filePaths;

	const [state, setState] = useState<ArticleCheckState>("checking");
	const [problems, setProblems] = useState<ArticleProblems>(noProblems);
	const requestRef = useRef(0);
	const controllerRef = useRef<AbortController>(null);

	const run = useCallback((): Promise<ArticleProblems | null> => {
		const id = ++requestRef.current;
		// a newer check replaces the older one: the server need not finish parsing for a thrown-away answer
		controllerRef.current?.abort();
		const controller = new AbortController();
		controllerRef.current = controller;
		let timer: ReturnType<typeof setTimeout>;
		const timeout = new Promise<null>((resolve) => {
			timer = setTimeout(() => resolve(null), ARTICLE_CHECK_TIMEOUT_MS);
		});
		const request = fetchProblems(
			getApiUrlCreator().getHealthcheckUrl(),
			filePathsRef.current,
			controller.signal,
		).catch(() => null);
		return Promise.race([request, timeout]).then((result) => {
			clearTimeout(timer);
			if (id !== requestRef.current) return result;
			if (!result) controller.abort();
			setProblems(result ?? noProblems);
			setState(result ? "done" : "failed");
			return result;
		});
	}, [getApiUrlCreator]);

	const scheduleRef = useRef<ReturnType<typeof setTimeout>>(null);
	const schedule = useCallback(() => {
		if (filePathsRef.current.length > ARTICLE_AUTO_RECHECK_LIMIT) return;
		clearTimeout(scheduleRef.current);
		scheduleRef.current = setTimeout(() => void run(), ARTICLE_RECHECK_DELAY_MS);
	}, [run]);

	const stop = useCallback(() => {
		clearTimeout(scheduleRef.current);
		requestRef.current++;
		controllerRef.current?.abort();
	}, []);
	useEffect(() => stop, [stop]);

	const filePathsKey = filePaths.join("\n");
	const filePathsKeyRef = useRef(filePathsKey);

	// each opening starts from «checking»: the panel stays mounted, and the last result may be stale
	const checkedThisOpeningRef = useRef(false);
	useEffect(() => {
		if (!isOpen) {
			checkedThisOpeningRef.current = false;
			stop();
			setState("checking");
			setProblems(noProblems);
			return;
		}
		if (!isReady || checkedThisOpeningRef.current) return;
		checkedThisOpeningRef.current = true;
		// this check already covers the list that just arrived: the list watcher must not repeat it
		filePathsKeyRef.current = filePathsKey;
		void run();
	}, [isOpen, isReady, filePathsKey, run, stop]);

	useEffect(() => {
		if (filePathsKeyRef.current === filePathsKey) return;
		filePathsKeyRef.current = filePathsKey;
		if (isOpen && checkedThisOpeningRef.current) schedule();
	}, [filePathsKey, isOpen, schedule]);

	// a save changes an article without changing the list: the index event follows every save
	useEffect(() => {
		if (!isOpen) return;
		const token = GitIndexService.events.on("index-changed", () => {
			if (checkedThisOpeningRef.current) schedule();
		});
		return () => GitIndexService.events.off(token);
	}, [isOpen, schedule]);

	// The index event comes well after a save (its own debounce and a status read), so a click cannot
	// rely on it: it saves the open article and checks once more itself.
	const checkNow = useCallback(async () => {
		clearTimeout(scheduleRef.current);
		await getEditorStore().flushUpdate?.();
		return run();
	}, [run]);

	return { state, problems, checkNow };
};

export default usePublishArticleCheck;
