import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import type {
	ConflictPropertyRow,
	ConflictPropertySide,
} from "@ext/git/core/GitConflict/components/ConflictPropertyRows";
import type { FrontmatterFields } from "@ext/git/core/GitConflict/components/useFrontmatterFields";
import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import t from "@ext/localization/locale/translate";
import { useMemo, useRef } from "react";

/** The disputes of the open article one place answers, as rows, and the way to answer them. */
const useDisputeConflict = (
	{ iconOf, labelOf, valueOf }: FrontmatterFields,
	filter?: (dispute: PropertyDispute) => boolean,
) => {
	const apiUrlCreator = useApiUrlCreator();
	const { data } = useArticleConflict();

	const rows = useMemo(
		(): ConflictPropertyRow[] =>
			(data?.disputes ?? [])
				.filter((dispute: PropertyDispute) => (filter ? filter(dispute) : true))
				.map((dispute: PropertyDispute) => ({
					decided: dispute.decided,
					icon: iconOf(dispute.key),
					incoming: valueOf(dispute.key, dispute.incoming),
					key: dispute.key,
					label: labelOf(dispute.key),
					mine: valueOf(dispute.key, dispute.mine),
				})),
		[data, filter, iconOf, labelOf, valueOf],
	);

	// Answers run one after another in the order given: two clicks racing each other would leave the
	// rows mixed instead of on the last one. The reload carries the title and properties into the page.
	const queue = useRef<Promise<void>>(Promise.resolve());
	const pick = (picked: ConflictPropertyRow[], side: ConflictPropertySide) => {
		queue.current = queue.current.then(async () => {
			for (const row of picked)
				await FetchService.fetch(apiUrlCreator.resolveArticleDispute({ property: row.key }, side));
			await ArticleUpdaterService.update(apiUrlCreator);
		});
		return queue.current;
	};

	const sides = new Set(rows.map((row) => row.decided));
	const chosen = sides.size === 1 ? ([...sides][0] ?? null) : null;
	const author = data?.incomingCommit?.authorName || t("diff.conflict.panel.other-version");
	const date = data?.incomingCommit ? new Date(data.incomingCommit.timestamp * 1000).toISOString() : null;

	return { author, chosen, date, pick, resolved: rows.every((row) => row.decided), rows };
};

export default useDisputeConflict;
