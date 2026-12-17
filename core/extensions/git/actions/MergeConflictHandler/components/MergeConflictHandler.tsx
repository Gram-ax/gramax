import FileInput from "@components/Atoms/FileInput/FileInput";
import getCodeLensDefaultText from "@components/Atoms/FileInput/getCodeLenseDefaultText";
import getFileInputDefaultLanguage from "@components/Atoms/FileInput/getFileInputDefaultLanguage";
import SidebarArticleElement from "@components/Layouts/Sidebar";
import { cn } from "@core-ui/utils/cn";
import getCodeLensReversedText from "@ext/git/actions/MergeConflictHandler/error/logic/getCodeLensReversedText";
import reverseMergeStatus from "@ext/git/actions/MergeConflictHandler/logic/GitMergeStatusReverse";
import haveConflictWithFileDelete from "@ext/git/actions/MergeConflictHandler/logic/haveConflictWithFileDelete";
import FileInputMergeConflict, {
	type CodeLensText,
} from "@ext/git/actions/MergeConflictHandler/Monaco/logic/FileInputMergeConflict";
import { GitMarkers } from "@ext/git/actions/MergeConflictHandler/Monaco/logic/mergeConflictParser";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import ArticleConflictFileView from "@ext/git/core/GitConflict/components/ArticleConflictFileView";
import type { ConflictFileSideChoice } from "@ext/git/core/GitConflict/components/ConflictFileView";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarProvider,
} from "@ui-kit/Sidebar";
import { DisabledReason, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { editor } from "monaco-editor";
import type * as monacoType from "monaco-editor/esm/vs/editor/editor.api";
import { useCallback, useEffect, useRef, useState } from "react";
import SidebarArticleLink from "../../Publish/components/SidebarArticleLink";
import type { GitMergeResultContent } from "../model/GitMergeResultContent";

interface MergeFileModel {
	mergeFile: GitMergeResultContent;
	conflictsCount: number;
	editorState: {
		textModel: editor.IModel;
		viewState: editor.ICodeEditorViewState;
	};
}

const makeDeleteConflictContent = (content: string): string => {
	return `${GitMarkers.startHeader} Deleted content\n\n${GitMarkers.splitter}\n${content}\n${GitMarkers.endFooter} Added content`;
};

const initMergeFilesModel = (mergeFiles: GitMergeResultContent[]): MergeFileModel[] => {
	return mergeFiles
		.filter((f) => f.status !== GitMergeStatus.BothDeleted)
		.map((f) => {
			if (f.isBinary) {
				return {
					conflictsCount: f.resolvedSide ? 0 : 1,
					mergeFile: { ...f, content: "" },
					editorState: { textModel: null, viewState: null },
				};
			}

			const isConflictWithFileDelete = haveConflictWithFileDelete(f.status);
			const content = isConflictWithFileDelete ? makeDeleteConflictContent(f.content) : f.content;

			return {
				conflictsCount: null,
				mergeFile: { ...f, content },
				editorState: { textModel: null, viewState: null },
			};
		});
};

const getCodeLensText = (type: GitMergeStatus, reverseMerge: boolean): CodeLensText => {
	const resolvedType = reverseMerge ? reverseMergeStatus(type) : type;
	const codeLensText = reverseMerge ? getCodeLensReversedText() : getCodeLensDefaultText();
	switch (resolvedType) {
		case GitMergeStatus.AddedByThem:
			return {
				...codeLensText,
				mergeWithDeletionHeader: t("git.merge.conflict.added-by-them"),
			};
		case GitMergeStatus.AddedByUs:
			return {
				...codeLensText,
				mergeWithDeletionHeader: t("git.merge.conflict.added-by-us"),
			};
		case GitMergeStatus.DeletedByThem:
			return {
				...codeLensText,
				mergeWithDeletionHeader: t("git.merge.conflict.deleted-by-them"),
			};
		case GitMergeStatus.DeletedByUs:
			return {
				...codeLensText,
				mergeWithDeletionHeader: t("git.merge.conflict.deleted-by-us"),
			};
		default:
			return codeLensText;
	}
};

const MergeConflictHandler = ({
	rawFiles,
	onMerge,
	reverseMerge,
}: {
	rawFiles: GitMergeResultContent[];
	onMerge: (result: GitMergeResultContent[]) => void;
	reverseMerge: boolean;
}) => {
	const [mergeFilesModel, setMergeFilesModel] = useState<MergeFileModel[]>(() => initMergeFilesModel(rawFiles));
	const mergeFilesModelRef = useRef(mergeFilesModel);
	mergeFilesModelRef.current = mergeFilesModel;

	const [selectedIdx, setSelectedIdx] = useState(0);
	const currentIdx = useRef(0);

	const editorRef = useRef<editor.IStandaloneCodeEditor>(null);
	const monacoRef = useRef<typeof monacoType>(null);
	const fileInputMergeConflictRef = useRef<FileInputMergeConflict>(null);

	const currentModel = mergeFilesModel[selectedIdx];
	const isCurrentBinary = Boolean(currentModel?.mergeFile.isBinary);
	const firstTextIdx = mergeFilesModel.findIndex((model) => !model.mergeFile.isBinary);
	const isAllMergesResolved = mergeFilesModel.every((m) => m.conflictsCount === 0);

	const currentOnMerge = useCallback(() => {
		onMerge(mergeFilesModelRef.current.map((m) => m.mergeFile));
	}, [onMerge]);

	const handleBinaryResolve = useCallback((idx: number, side: ConflictFileSideChoice) => {
		setMergeFilesModel((prev) => {
			const next = prev.map((model, modelIdx) =>
				modelIdx === idx
					? {
							...model,
							conflictsCount: 0,
							mergeFile: { ...model.mergeFile, resolvedSide: side },
						}
					: model,
			);
			mergeFilesModelRef.current = next;
			return next;
		});
	}, []);

	const initModelsExceptFirst = (firstIdx: number) => {
		mergeFilesModelRef.current.forEach((model, idx) => {
			if (idx === firstIdx || model.mergeFile.isBinary) return;
			model.editorState.textModel = monacoRef.current.editor.createModel(
				model.mergeFile.content,
				getFileInputDefaultLanguage(),
			);
		});
	};

	const initConflictsCount = () => {
		const models = mergeFilesModelRef.current;
		models.forEach((model) => {
			if (model.mergeFile.isBinary) return;
			model.conflictsCount = FileInputMergeConflict.getMergeConflictDescriptor(
				monacoRef.current,
				model.editorState.textModel,
			).length;
		});
		const next = [...models];
		mergeFilesModelRef.current = next;
		setMergeFilesModel(next);
	};

	useEffect(() => {
		const keydownHandler = (e: KeyboardEvent) => {
			if (e.code === "Enter" && (e.ctrlKey || e.metaKey) && isAllMergesResolved) currentOnMerge();
		};

		document.addEventListener("keydown", keydownHandler, false);
		return () => {
			document.removeEventListener("keydown", keydownHandler, false);
		};
	}, [isAllMergesResolved, currentOnMerge]);

	useEffect(() => {
		if (isCurrentBinary || !editorRef.current) return;
		editorRef.current.layout?.();
		editorRef.current.focus();
	}, [isCurrentBinary]);

	const handleSidebarItemClick = (idx: number) => {
		const models = mergeFilesModelRef.current;
		const prevIdx = currentIdx.current;
		currentIdx.current = idx;
		setSelectedIdx(idx);

		const mergeModelBefore = models[prevIdx];
		if (editorRef.current && mergeModelBefore && !mergeModelBefore.mergeFile.isBinary) {
			mergeModelBefore.editorState.viewState = editorRef.current.saveViewState();
		}

		const currentMergeModel = models[idx];
		if (!currentMergeModel || currentMergeModel.mergeFile.isBinary) return;

		if (fileInputMergeConflictRef.current) {
			const isConflictWithFileDelete = haveConflictWithFileDelete(currentMergeModel.mergeFile.status);
			fileInputMergeConflictRef.current.haveConflictWithFileDelete = isConflictWithFileDelete;
			fileInputMergeConflictRef.current.codeLensText = getCodeLensText(
				currentMergeModel.mergeFile.status,
				reverseMerge,
			);
		}

		if (editorRef.current) {
			editorRef.current.setModel(currentMergeModel.editorState.textModel);
			fileInputMergeConflictRef.current?.onChange();
			editorRef.current.restoreViewState(currentMergeModel.editorState.viewState);
			editorRef.current.focus();
		}
	};

	return (
		<SidebarProvider className="h-full min-h-[unset] max-h-full overflow-hidden [&_li]:mb-0 [&_li]:leading-[unset] [&_ul]:!list-none">
			<Sidebar className="h-full" collapsible="none" data-qa={`article-git-modal`}>
				<SidebarContent className="left-sidebar">
					<SidebarGroup>
						<SidebarGroupContent>
							<SidebarMenu>
								{mergeFilesModel.map((model, idx) => {
									const isLoading = model.conflictsCount === null;
									const haveConflict = model.conflictsCount > 0;
									const conflictIndicator = (
										<span
											className={cn(
												"flex items-center gap-0.5",
												haveConflict ? "text-status-error" : "text-status-success",
											)}
										>
											<Icon icon={haveConflict ? "circle-x" : "check"} size="sm" />
											{haveConflict && (
												<span className="text-xs tabular-nums">{model.conflictsCount}</span>
											)}
										</span>
									);
									const conflictCounterOrCheck = haveConflict ? (
										<Tooltip>
											<TooltipTrigger asChild>{conflictIndicator}</TooltipTrigger>
											<TooltipContent>{t("git.merge.conflict.conflicts")}</TooltipContent>
										</Tooltip>
									) : (
										conflictIndicator
									);
									return (
										<SidebarMenuItem key={model.mergeFile.path}>
											<SidebarMenuButton
												className="h-auto"
												isActive={selectedIdx === idx}
												onClick={() => handleSidebarItemClick(idx)}
											>
												<div className="flex w-full items-center justify-between gap-2">
													<div className="overflow-hidden">
														<SidebarArticleElement title={model.mergeFile.title} />
														<SidebarArticleLink filePath={{ path: model.mergeFile.path }} />
													</div>
													{isLoading ? null : conflictCounterOrCheck}
												</div>
											</SidebarMenuButton>
										</SidebarMenuItem>
									);
								})}
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				</SidebarContent>
				<SidebarFooter className="left-sidebar-footer">
					<div className="p-4">
						<DisabledReason disabled={!isAllMergesResolved} reason={t("disabled-reason.merge-unresolved")}>
							<Button
								className="w-full"
								disabled={!isAllMergesResolved}
								onClick={currentOnMerge}
								variant="primary"
							>
								{t("confirm")}
							</Button>
						</DisabledReason>
					</div>
				</SidebarFooter>
			</Sidebar>
			<main className="w-full max-w-full overflow-hidden">
				{isCurrentBinary && currentModel && (
					<ArticleConflictFileView
						key={currentModel.mergeFile.path}
						onResolve={(side) => handleBinaryResolve(selectedIdx, side)}
						path={currentModel.mergeFile.path}
						selectedSide={currentModel.mergeFile.resolvedSide ?? null}
					/>
				)}
				{firstTextIdx !== -1 && (
					<div className={cn("flex-1 h-full", isCurrentBinary && "hidden")}>
						<FileInput
							height={"100%"}
							loading={<Loader size="lg" />}
							onChange={(value) => {
								const models = mergeFilesModelRef.current;
								const activeModel = models[currentIdx.current];
								if (!activeModel || activeModel.mergeFile.isBinary) return;
								activeModel.mergeFile.content = value;
								const mergeConflictDescriptor =
									fileInputMergeConflictRef.current?.mergeConfilctDescriptor ?? [];
								activeModel.conflictsCount = mergeConflictDescriptor.length;
								const next = [...models];
								mergeFilesModelRef.current = next;
								setMergeFilesModel(next);
							}}
							onMount={(e, m, fileInputMergeConflict) => {
								editorRef.current = e;
								monacoRef.current = m;
								fileInputMergeConflictRef.current = fileInputMergeConflict;

								const models = mergeFilesModelRef.current;
								const textIdx = models.findIndex((model) => !model.mergeFile.isBinary);
								if (textIdx === -1) return;

								models[textIdx].editorState.textModel = e.getModel();
								models[textIdx].editorState.viewState = e.saveViewState();

								initModelsExceptFirst(textIdx);
								initConflictsCount();

								const activeIdx = !models[currentIdx.current]?.mergeFile.isBinary
									? currentIdx.current
									: textIdx;
								if (fileInputMergeConflictRef.current) {
									const activeStatus = models[activeIdx].mergeFile.status;
									fileInputMergeConflictRef.current.haveConflictWithFileDelete =
										haveConflictWithFileDelete(activeStatus);
									fileInputMergeConflictRef.current.codeLensText = getCodeLensText(
										activeStatus,
										reverseMerge,
									);
								}
								if (activeIdx !== textIdx) {
									e.setModel(models[activeIdx].editorState.textModel);
									fileInputMergeConflictRef.current?.onChange();
								}
								if (!models[currentIdx.current]?.mergeFile.isBinary) e.focus();
							}}
							style={{ padding: "unset" }}
							value={mergeFilesModel[firstTextIdx].mergeFile.content}
						/>
					</div>
				)}
			</main>
		</SidebarProvider>
	);
};

export default MergeConflictHandler;
