import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { DIFF_CONTAINERS, IGNORED_ATTRS, IGNORED_MARKS, PAIR_BY_NODE } from "@ext/git/core/Diff/logic/canonicalChanges";
import type { DiffExtensionProps } from "@ext/git/core/Diff/logic/DiffExtension";
import DiffLinesExtension from "@ext/git/core/Diff/logic/DiffExtension";
import { getReactNodeRenderers } from "@ext/git/core/Diff/logic/getReactNodeRenderers";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import flattenGitConflict from "@ext/markdown/elements/gitConflict/edit/logic/flattenGitConflict";
import { useSetting } from "@ext/settings/logic/hooks";
import { DiffExtension, type DiffOptions } from "@gaurussel/tiptap-diff-utility";
import type { Editor, Extensions, JSONContent } from "@tiptap/core";
import { useCallback, useEffect, useMemo, useRef } from "react";

interface GetDiffExtensionsProps extends Partial<DiffExtensionProps> {
	oldContent?: JSONContent;
	enabled?: boolean;
	oldApiUrlCreator?: ApiUrlCreator;
	oldCatalogProps?: ClientCatalogProps;
	isOldContextLoading?: boolean;
}

interface UseDiffExtensionsResult {
	extensions: Extensions;
	onEditorCreate: (editor: Editor) => void;
	/** The only safe way to update options: the library merges each patch with the mount-time options, so a raw partial `setDiffOptions` resets the rest. */
	updateDiffOptions: (patch: Partial<DiffOptions>) => void;
}

export const useDiffExtensions = ({
	oldContent,
	enabled = true,
	isLeftPinned,
	oldScope,
	newScope,
	articlePath,
	oldApiUrlCreator,
	oldCatalogProps,
	isOldContextLoading,
	...diffProps
}: GetDiffExtensionsProps): UseDiffExtensionsResult => {
	const oldContext = useMemo(
		() =>
			oldApiUrlCreator && oldCatalogProps
				? { apiUrlCreator: oldApiUrlCreator, catalogProps: oldCatalogProps }
				: undefined,
		[oldApiUrlCreator, oldCatalogProps],
	);
	const editorRef = useRef<Editor | null>(null);

	const [sensitivity] = useSetting("contentCompare.sensitivity");
	const [minSimilarity] = useSetting("contentCompare.minSimilarity");
	const [debounce] = useSetting("contentCompare.debounce");
	const [minMatchLength] = useSetting("contentCompare.minMatchLength");
	const [stopWordMinBlocks] = useSetting("contentCompare.stopWordMinBlocks");
	const [cutDownMinWords] = useSetting("contentCompare.cutDownMinWords");
	const [cutDownMinKept] = useSetting("contentCompare.cutDownMinKept");

	const isLoading = !!isOldContextLoading;

	const optionsRef = useRef<DiffOptions>(null);
	if (!optionsRef.current) {
		optionsRef.current = {
			enabled,
			baseline: oldContent,
			sensitivity,
			minSimilarity,
			debounceMs: debounce,
			minMatchLength,
			stopWordMinBlocks,
			cutDownMinWords,
			cutDownMinKept,
			ignoreMarks: IGNORED_MARKS,
			ignoreAttrs: IGNORED_ATTRS,
			containers: DIFF_CONTAINERS,
			pairBy: PAIR_BY_NODE,
			flatten: flattenGitConflict,
			normalize: normalizeForDiff,
			react: getReactNodeRenderers({ oldContext, isLoading }),
		};
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: contents are read on recompute, but must not trigger one — that would reset the baseline on every edit
	const diffExtensions = useMemo(
		() => [
			DiffLinesExtension.configure({
				...diffProps,
				isLeftPinned,
				oldScope,
				newScope,
				articlePath,
			}),
			DiffExtension.configure(optionsRef.current),
		],
		[enabled, isLeftPinned, oldScope, newScope, articlePath],
	);

	/** A switch or a baseline asked for before the editor was there; replayed once it is. */
	const missedRef = useRef(false);

	/**
	 * Hands the library the whole option set, which is the only way `enabled` reaches it: it re-reads
	 * the flag from its own copy on every recompute, and `extension.options` is not that copy.
	 *
	 * On the next microtask, because the command leaves an uncancelled deferred dispatch and a mode
	 * switch that destroys the editor in the same breath would recompute through a null schema.
	 */
	const handOverOptions = useCallback((editor: Editor) => {
		queueMicrotask(() => {
			if (editor.isDestroyed) return;
			editor.commands.setDiffOptions(optionsRef.current);
		});
	}, []);

	const applyDiffOptions = useCallback(
		(editor: Editor, patch: Partial<DiffOptions>) => {
			const extension = editor.extensionManager.extensions.find((extension) => extension.name === "diff");
			if (!extension) return;
			Object.assign(extension.options, optionsRef.current);
			if ("enabled" in patch) handOverOptions(editor);

			// The library reads `baseline` from options only at plugin creation; a live instance needs the command.
			if ("baseline" in patch && patch.baseline) {
				editor.commands.setDiffBaseline(patch.baseline);
				editor.commands.setDiffEnabled(!!optionsRef.current.enabled);
				return;
			}
			if ("enabled" in patch) {
				editor.commands.setDiffEnabled(!!patch.enabled);
				return;
			}
			// Anything else is an option the extension reads on its own: a slider tick or a renderer swap
			// must not re-arm the baseline, which recomputes the whole comparison.
		},
		[handOverOptions],
	);

	const updateDiffOptions = useCallback(
		(patch: Partial<DiffOptions>) => {
			optionsRef.current = { ...optionsRef.current, ...patch };
			const editor = editorRef.current;
			if (!editor || editor.isDestroyed) {
				if ("enabled" in patch || "baseline" in patch) missedRef.current = true;
				return;
			}
			applyDiffOptions(editor, patch);
		},
		[applyDiffOptions],
	);

	// The editor announces itself after the first effects of the components that drive the
	// comparison, so what they asked for in the meantime is applied here instead of being lost.
	const onEditorCreate = useCallback(
		(editor: Editor) => {
			editorRef.current = editor;
			if (!missedRef.current) return;
			missedRef.current = false;
			applyDiffOptions(editor, { baseline: optionsRef.current.baseline, enabled: optionsRef.current.enabled });
		},
		[applyDiffOptions],
	);

	useEffect(() => {
		updateDiffOptions({
			sensitivity,
			minSimilarity,
			debounceMs: debounce,
			minMatchLength,
			stopWordMinBlocks,
			cutDownMinWords,
			cutDownMinKept,
		});
	}, [
		debounce,
		minMatchLength,
		minSimilarity,
		sensitivity,
		stopWordMinBlocks,
		cutDownMinWords,
		cutDownMinKept,
		updateDiffOptions,
	]);

	// Kept apart from numeric settings: `LiveDiff` sets the old-revision context and a settings change must not overwrite it.
	useEffect(() => {
		updateDiffOptions({ react: getReactNodeRenderers({ oldContext, isLoading }) });
	}, [updateDiffOptions, oldContext, isLoading]);

	return { extensions: diffExtensions, onEditorCreate, updateDiffOptions };
};
