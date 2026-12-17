import { MinimizedArticleStyled } from "@components/Article/MiniArticle";
import { classNames } from "@components/libs/classNames";
import Path from "@core/FileProvider/Path/Path";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import useGetArticleContextData from "@core-ui/ScopedContextWrapper/useGetArticleContextData";
import {
	ApiUrlCreatorStoreProvider,
	useApiUrlCreator,
} from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import {
	CatalogStoreProvider,
	useCatalogPropsStore,
} from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import DiffPreviewCollapse from "@ext/git/core/Diff/components/DiffPreviewCollapse";
import { DIFF_PREVIEW_CLASS } from "@ext/git/core/Diff/components/diffPreviewClass";
import { conflictPreviewCompareOptions } from "@ext/git/core/Diff/logic/conflicts/previewCompareOptions";
import { getReactNodeRenderers } from "@ext/git/core/Diff/logic/getReactNodeRenderers";
import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import ElementGroups from "@ext/markdown/core/element/ElementGroups";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import type { GitConflictSideData } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { DiffExtension, type DiffMode } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { EditorContent, useEditor } from "@tiptap/react";
import { useMemo } from "react";

interface GitConflictSidePreviewProps {
	side: GitConflictSideData;
	baseline?: JSONContent;
	mode: DiffMode;
	wholeArticle?: boolean;
	collapseDeleted?: boolean;
}

type OldArticleContext = Parameters<typeof getReactNodeRenderers>[0]["oldContext"];

interface SidePreviewEditorProps extends GitConflictSidePreviewProps {
	oldContext?: OldArticleContext;
}

const SidePreviewEditor = ({
	side,
	baseline,
	mode,
	wholeArticle,
	collapseDeleted = true,
	oldContext,
}: SidePreviewEditorProps) => {
	const extensions = useMemo(
		() => [
			...getExtensions({ includeResources: true }),
			Comment.configure({ appendCommentToBody: true }),
			Document.configure({ content: `paragraph ${ElementGroups.block}+` }),
			...(baseline
				? [
						DiffPreviewCollapse.configure({ enabled: collapseDeleted }),
						DiffExtension.configure({
							...conflictPreviewCompareOptions(),
							baseline,
							debounceMs: 0,
							enabled: true,
							mode,
							react: getReactNodeRenderers({ oldContext }),
						}),
					]
				: []),
		],
		[baseline, collapseDeleted, mode, oldContext],
	);
	const editor = useEditor(
		{
			extensions,
			content: { type: "doc", content: side.content },
			editable: false,
		},
		[side.content, extensions],
	);

	return (
		<MinimizedArticleStyled>
			<div className={classNames("article-body", {}, ["popup-article", DIFF_PREVIEW_CLASS])}>
				<EditorContent data-iseditable={false} data-whole-article={wholeArticle || undefined} editor={editor} />
			</div>
		</MinimizedArticleStyled>
	);
};

interface IncomingScopedSidePreviewProps extends GitConflictSidePreviewProps {
	apiUrlCreator: ApiUrlCreator;
	catalogProps: ClientCatalogProps;
	source: { commitOid: string; path: string };
}

const IncomingScopedSidePreview = ({
	side,
	baseline,
	mode,
	wholeArticle,
	collapseDeleted = true,
	apiUrlCreator,
	catalogProps,
	source,
}: IncomingScopedSidePreviewProps) => {
	const {
		catalogProps: scopedCatalogProps,
		apiUrlCreator: scopedApiUrlCreator,
		isLoading,
		loadFailed,
	} = useGetArticleContextData({
		articlePath: Path.join(catalogProps.basePath ?? catalogProps.name, source.path),
		catalogName: catalogProps.name,
		scope: { commit: source.commitOid },
	});

	const oldContext = useMemo(() => ({ apiUrlCreator, catalogProps }), [apiUrlCreator, catalogProps]);

	if (loadFailed) {
		return (
			<SidePreviewEditor
				baseline={baseline}
				collapseDeleted={collapseDeleted}
				mode={mode}
				side={side}
				wholeArticle={wholeArticle}
			/>
		);
	}

	if (isLoading) {
		return <div className={classNames("article-body", {}, ["popup-article", DIFF_PREVIEW_CLASS])} />;
	}

	return (
		<ApiUrlCreatorStoreProvider value={scopedApiUrlCreator}>
			<CatalogStoreProvider data={scopedCatalogProps}>
				<ResourceService.Provider>
					<SidePreviewEditor
						baseline={baseline}
						collapseDeleted={collapseDeleted}
						mode={mode}
						oldContext={oldContext}
						side={side}
						wholeArticle={wholeArticle}
					/>
				</ResourceService.Provider>
			</CatalogStoreProvider>
		</ApiUrlCreatorStoreProvider>
	);
};

export const GitConflictSidePreview = ({
	side,
	baseline,
	mode,
	wholeArticle,
	collapseDeleted = true,
}: GitConflictSidePreviewProps) => {
	const catalogProps = useCatalogPropsStore((state) => state.data);
	const apiUrlCreator = useApiUrlCreator();

	if (side.kind === "incoming" && side.source && catalogProps?.name && apiUrlCreator) {
		return (
			<IncomingScopedSidePreview
				apiUrlCreator={apiUrlCreator}
				baseline={baseline}
				catalogProps={catalogProps}
				collapseDeleted={collapseDeleted}
				mode={mode}
				side={side}
				source={side.source}
				wholeArticle={wholeArticle}
			/>
		);
	}

	return (
		<SidePreviewEditor
			baseline={baseline}
			collapseDeleted={collapseDeleted}
			mode={mode}
			side={side}
			wholeArticle={wholeArticle}
		/>
	);
};
