import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import useDiff from "@ext/git/core/Diff/logic/hooks/useDiff";
import { useDiffStyles } from "@ext/git/core/Diff/logic/hooks/useDiffStyles";
import shutdownDiff from "@ext/git/core/Diff/logic/shutdownDiff";
import type { DiffItemContentData } from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";
import getArticleWithTitle from "@ext/markdown/elements/article/edit/logic/getArticleWithTitle";
import type { DiffOptions } from "@gaurussel/tiptap-diff-utility";
import type { Editor } from "@tiptap/core";
import type { Node } from "prosemirror-model";
import { useCallback, useEffect, useRef, useState } from "react";

interface ProviderItemDiffProps {
	editor: Editor | null;
	enabled: boolean;
	/** In the repository; without it there is nothing to compare with. */
	path?: string;
	title: string;
	updateDiffOptions: (patch: Partial<DiffOptions>) => void;
}

/**
 * A skill, a template or a fragment has no route to carry `diff=1`: its changes are compared with the
 * published version while `enabled`. An item not yet published comes back without an edit tree and is
 * compared with an empty article; a failed read leaves the comparison off.
 */
const useProviderItemDiff = ({ editor, enabled, path, title, updateDiffOptions }: ProviderItemDiffProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const [comparison, setComparison] = useState<{ editor: Editor; path: string; doc: Node } | null>(null);
	useDiffStyles(enabled && !!path);
	const titleRef = useRef(title);
	titleRef.current = title;
	const isOn = useRef(false);

	useEffect(() => {
		const turnOff = () => {
			if (!isOn.current) return;
			isOn.current = false;
			setComparison(null);
			shutdownDiff(editor, updateDiffOptions);
		};
		if (!enabled || !path || !editor || editor.isDestroyed) return turnOff();
		turnOff();

		const controller = new AbortController();
		const url = apiUrlCreator.getVersionControlDiffItemContentUrl("HEAD", path);
		FetchService.fetch<DiffItemContentData>(
			url,
			undefined,
			MimeTypes.text,
			Method.POST,
			false,
			undefined,
			controller.signal,
		)
			.then(async (res) => {
				if (controller.signal.aborted || !res.ok) return;
				const published = await res.json();
				if (controller.signal.aborted) return;
				if (editor.isDestroyed) return;
				const baseline = published?.editTree ?? getArticleWithTitle(titleRef.current, null);
				const doc = editor.schema.nodeFromJSON(baseline);
				isOn.current = true;
				editor.commands.updateDiffContext({ articlePath: path, oldScope: "HEAD", newScope: null });
				updateDiffOptions({
					enabled: true,
					baseline,
				});
				setComparison({ editor, path, doc });
			})
			.catch(() => {
				if (!controller.signal.aborted) turnOff();
			});
		return () => controller.abort();
	}, [editor, enabled, path, apiUrlCreator, updateDiffOptions]);

	const baselineDoc = comparison?.editor === editor && comparison?.path === path ? comparison.doc : null;
	const baseline = useCallback(() => baselineDoc, [baselineDoc]);
	useDiff({
		newEditor: enabled && path && baselineDoc ? editor : null,
		baseline,
		newApiUrlCreator: apiUrlCreator,
		oldApiUrlCreator: null,
	});
};

export default useProviderItemDiff;
