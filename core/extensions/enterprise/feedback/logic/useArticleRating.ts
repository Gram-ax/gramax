import { BACKGROUND_READ, RequestStatus, useApi, useDeferApi } from "@core-ui/hooks/useApi";
import { asksWhy } from "@ext/enterprise/feedback/logic/articleRating";
import { toastNotSaved } from "@ext/enterprise/feedback/logic/toastNotSaved";
import type { ArticleRatingState, FeedbackWriteResult } from "@ext/enterprise/feedback/types";
import { useCallback, useState } from "react";

const QUIET_READ = Object.freeze({ ...BACKGROUND_READ, consumeError: true });
const WRITE = Object.freeze({ consumeError: true });

export const useArticleRating = () => {
	const [mine, setMine] = useState<number | null>(null);
	const [thanked, setThanked] = useState(false);
	/** A low mark was just given and the reader has not said yet what is wrong. */
	const [asking, setAsking] = useState(false);

	const { data: state } = useApi<ArticleRatingState>({
		url: (api) => api.getArticleRating(),
		opts: QUIET_READ,
		auto: true,
		onDone: (loaded) => {
			if (loaded.kind === "ready") setMine(loaded.mine);
		},
	});
	const { call: send, status } = useDeferApi<FeedbackWriteResult>({
		url: (api) => api.setArticleRating(),
		opts: WRITE,
	});
	const saving = status === RequestStatus.Loading;

	const rate = useCallback(
		async (value: number) => {
			if (saving || mine === value || state?.kind !== "ready") return;
			// The mark shows at once and goes back if the server does not take it, as a notification's read mark does.
			const previous = { mine, thanked, asking };
			const asks = asksWhy(state.rating, value);
			setMine(value);
			// A mark that asks for an explanation is thanked for once the explanation is sent.
			setThanked(!asks);
			setAsking(asks);
			if ((await send({ opts: { parse: "json", body: { value } } }))?.success) return;
			setMine(previous.mine);
			setThanked(previous.thanked);
			setAsking(previous.asking);
			toastNotSaved();
		},
		[saving, mine, thanked, asking, state, send],
	);

	const explain = useCallback(
		async (reason: string) => {
			if (saving || mine === null) return;
			const saved = await send({ opts: { parse: "json", body: { value: mine, reason } } });
			if (!saved?.success) return toastNotSaved();
			setAsking(false);
			setThanked(true);
		},
		[saving, mine, send],
	);

	return { state, mine, thanked, asking, saving, rate, explain };
};
