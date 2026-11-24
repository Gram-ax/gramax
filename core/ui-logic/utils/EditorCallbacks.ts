import type { UpdateItemPropsResult } from "@app/commands/item/updateProps";
import type { Router } from "@core/Api/Router";
import type PageDataContext from "@core/Context/PageDataContext";
import { uniqueName } from "@core/utils/uniqueName";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import type { BaseEditorContext, EditorContext, EditorPasteHandler } from "@core-ui/stores/EditorStore";
import { span } from "@ext/loggers/opentelemetry";
import { getClipboardOrigin } from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import { paste } from "@ext/markdown/elements/copyArticles/handlers/paste";
import imageHandlePaste, { clipboardHasRichText } from "@ext/markdown/elements/image/edit/logic/imageHandlePaste";
import videoHandlePaste from "@ext/markdown/elements/video/edit/logic/videoHandlePaste";
import { videoUploadTargetOf } from "@ext/markdown/elements/video/edit/logic/videoUpload";
import { withoutVideoPlaceholders } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import NavigationEvents, { type ItemRenamePatch } from "@ext/navigation/NavigationEvents";
import { useCallback } from "react";

type PasteArgs = Omit<Parameters<typeof paste>[0], "origin"> & { pageDataContext: PageDataContext };

/** A fragment copied in Gramax comes with its files; otherwise `pasteFiles` takes the files of the clipboard. */
export const pasteFragmentOrFiles = ({ pageDataContext, ...args }: PasteArgs, pasteFiles: () => boolean): boolean => {
	if (!args.event.clipboardData) return false;
	const pasted = paste({ ...args, origin: getClipboardOrigin(pageDataContext) });
	if (pasted || args.event.clipboardData.files.length === 0) return pasted;
	return pasteFiles();
};

export const createHandlePasteCallback = (
	resourceService: ResourceServiceType,
	pageDataContext: PageDataContext,
): EditorPasteHandler => {
	return (view, event, _slice, apiUrlCreator, articleProps, catalogProps) =>
		pasteFragmentOrFiles({ view, event, apiUrlCreator, resourceService, catalogProps, pageDataContext }, () => {
			const images = imageHandlePaste(view, event, articleProps.fileName, resourceService);
			const target = videoUploadTargetOf({ apiUrlCreator, articleProps, resourceService, catalogProps });
			const videos = !clipboardHasRichText(event) && videoHandlePaste(view, event, target);
			return images || videos;
		});
};

export const createOnUpdateCallback = (): ((editorContext: EditorContext) => Promise<void>) => {
	return useCallback(async (editorContext: EditorContext) => {
		const { editor, apiUrlCreator } = editorContext;
		const json = withoutVideoPlaceholders(editor.state).toJSON();
		json.content.shift();
		const articleContentEdit = JSON.stringify(json);
		const url = apiUrlCreator.updateArticleContent();
		const res = await FetchService.fetch(url, articleContentEdit, MimeTypes.json);
		// FetchService notifies on a non-ok response and returns it instead of throwing. Swallowing
		// that here would make forceSave report "saved" for a write that failed.
		if (!res.ok) throw new Error(`article content save failed: ${res.status}`);
	}, []);
};

export const createUpdateTitleFunction = () => {
	return async (context: BaseEditorContext, router: Router, title: string, fileName?: string) => {
		const { articleProps, apiUrlCreator } = context;

		// An untranslated stub has no title (`null`, only `external` names it), and the editor shows the
		// same as an empty first line. Callers compare with `!==`, so `null` vs "" reads as an edit here —
		// and the write puts an empty file with `external` in its frontmatter on disk.
		if (!fileName && (articleProps.title ?? "") === title) return;

		articleProps.title = title;
		// Not written into the shared props: a failed request would leave the article naming a file
		// that does not exist.
		const requestedFileName = fileName
			? uniqueName(
					fileName,
					await GetBrotherFileNames(articleProps.ref.path, apiUrlCreator, articleProps.fileName, fileName),
				)
			: articleProps.fileName;

		const url = apiUrlCreator.updateItemProps(articleProps.ref.path, requestedFileName);
		const res = await FetchService.fetch(
			url,
			JSON.stringify({
				...articleProps,
				fileName: requestedFileName,
				properties: context.propertyService?.articleProperties.map((prop) => ({
					id: prop.id,
					value: prop.value,
				})),
			}),
			MimeTypes.json,
		);

		if (!res.ok) return;
		const data: UpdateItemPropsResult = await res.json();

		if (!fileName) {
			// The title changed but the file did not, so nothing re-reads the page — and without this
			// the navigation tree, the links and the article header all keep the title the article was
			// opened with until the reader switches to another one.
			const patch: ItemRenamePatch = {
				ref: articleProps.ref,
				pathname: articleProps.pathname,
				fileName: requestedFileName,
				logicPath: articleProps.logicPath,
				title,
			};
			await announceRename(context, patch, false, data?.shownTitle);
			return patch;
		}

		if (!data?.pathname) return;
		const { pathname, ref, fileName: savedFileName, logicPath } = data;
		const patch: ItemRenamePatch = { ref, pathname, fileName: savedFileName, logicPath, title };

		// Announced before the url is replaced, so the page follows the move in place: re-reading it
		// for the new path would remount the article view and take the open editor with it.
		const { preventGoto } = await announceRename(context, patch, true, data.shownTitle);

		// The file has already moved; an address left behind 404s on the next reload.
		if (!preventGoto) await router.pushPath(pathname, undefined, { replace: true, keepSticky: true });
		return patch;
	};
};

/** Tells everyone holding the article by its old name what it became. Listeners may veto the goto. */
const announceRename = async (
	context: BaseEditorContext,
	patch: ItemRenamePatch,
	moved: boolean,
	shownTitle: string | undefined,
): Promise<{ preventGoto?: boolean }> => {
	const mutable: { preventGoto?: boolean } = {};
	await NavigationEvents.emit("item-rename", {
		from: context.articleProps.ref,
		patch,
		shownTitle,
		view: context.view ?? null,
		moved,
		mutable,
	}).catch((error) => span()?.recordException(error as Error));
	return mutable;
};

const GetBrotherFileNames = async (
	articlePath: string,
	apiUrlCreator: ApiUrlCreator,
	fileName?: string,
	newFileName?: string,
): Promise<string[]> => {
	const response = await FetchService.fetch(
		apiUrlCreator.getArticleBrotherFileNames(articlePath, fileName, newFileName),
	);
	if (!response.ok) return;
	const data = (await response.json()) as string[];
	return data;
};
