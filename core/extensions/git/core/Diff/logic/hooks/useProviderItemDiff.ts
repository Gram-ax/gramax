import Path from "@core/FileProvider/Path/Path";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import useGetArticleContextData from "@core-ui/ScopedContextWrapper/useGetArticleContextData";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import alignResourceHrefs from "@ext/git/core/Diff/logic/alignResourceHrefs";
import { getReactNodeRenderers } from "@ext/git/core/Diff/logic/getReactNodeRenderers";
import useDiff from "@ext/git/core/Diff/logic/hooks/useDiff";
import { useDiffStyles } from "@ext/git/core/Diff/logic/hooks/useDiffStyles";
import shutdownDiff from "@ext/git/core/Diff/logic/shutdownDiff";
import type { DiffItemContentData } from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";
import type { DiffOptions } from "@gaurussel/tiptap-diff-utility";
import type { Editor, JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface ProviderItemDiffProps {
	editor: Editor | null;
	enabled: boolean;
	/** In the repository; without it there is nothing to compare with. */
	path?: string;
	updateDiffOptions: (patch: Partial<DiffOptions>) => void;
}

interface ProviderComparison {
	editor: Editor;
	path: string;
	baseline: JSONContent;
	doc: Node;
}

const useProviderItemDiff = ({ editor, enabled, path, updateDiffOptions }: ProviderItemDiffProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const catalogBasePath = useCatalogPropsStore((state) => state.data?.basePath);
	const [comparison, setComparison] = useState<ProviderComparison | null>(null);
	useDiffStyles(enabled && !!path);
	const isOn = useRef(false);

	useEffect(() => {
		const turnOff = () => {
			if (!isOn.current) return;
			isOn.current = false;
			shutdownDiff(editor, updateDiffOptions);
		};
		setComparison(null);
		if (!enabled || !path || !editor || editor.isDestroyed) return turnOff();
		turnOff();

		const controller = new AbortController();
		const url = apiUrlCreator.getVersionControlDiffItemContentUrl("HEAD", path, false);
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
				if (controller.signal.aborted || editor.isDestroyed) return;
				if (!published?.tree) {
					setComparison(null);
					turnOff();
					return;
				}
				const baseline = alignResourceHrefs(published.tree, editor);
				const doc = editor.schema.nodeFromJSON(baseline);
				setComparison({ editor, path, baseline, doc });
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setComparison(null);
					turnOff();
				}
			});
		return () => controller.abort();
	}, [editor, enabled, path, apiUrlCreator, updateDiffOptions]);

	const activeComparison = comparison?.editor === editor && comparison?.path === path ? comparison : null;
	const needsOldContext = Boolean(enabled && path && activeComparison && catalogName);
	const oldArticlePath = needsOldContext ? Path.join(catalogBasePath || catalogName, path) : null;

	const {
		apiUrlCreator: oldApiUrlCreator,
		catalogProps: oldCatalogProps,
		isLoading: isOldContextLoading,
		loadFailed: oldContextLoadFailed,
	} = useGetArticleContextData({
		articlePath: oldArticlePath,
		catalogName: needsOldContext ? catalogName : null,
		scope: needsOldContext ? "HEAD" : undefined,
	});

	const oldContextReady = needsOldContext && !isOldContextLoading && !oldContextLoadFailed;
	const oldContext = useMemo(
		() => (oldContextReady ? { apiUrlCreator: oldApiUrlCreator, catalogProps: oldCatalogProps } : undefined),
		[oldContextReady, oldApiUrlCreator, oldCatalogProps],
	);

	const ready =
		Boolean(enabled && path && editor && !editor.isDestroyed && activeComparison) &&
		(!needsOldContext || !isOldContextLoading || oldContextLoadFailed);

	useEffect(() => {
		if (!ready || !editor || editor.isDestroyed || !activeComparison) return;
		isOn.current = true;
		editor.commands.updateDiffContext({
			articlePath: oldArticlePath ?? path,
			oldScope: "HEAD",
			newScope: null,
		});
		updateDiffOptions({
			enabled: true,
			baseline: activeComparison.baseline,
			react: getReactNodeRenderers({ oldContext }),
		});
	}, [ready, editor, activeComparison, oldArticlePath, path, oldContext, updateDiffOptions]);

	const baselineDoc = ready ? activeComparison.doc : null;
	const baseline = useCallback(() => baselineDoc, [baselineDoc]);
	useDiff({
		newEditor: ready && baselineDoc ? editor : null,
		baseline,
		newApiUrlCreator: apiUrlCreator,
		oldApiUrlCreator: null,
	});
};

export default useProviderItemDiff;
