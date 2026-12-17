import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import CodeBlock from "@ext/markdown/elements/codeBlockLowlight/render/component/CodeBlock";
import Note, { NoteType } from "@ext/markdown/elements/note/render/component/Note";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { Button } from "@ui-kit/Button";
import type { ToolsError } from "../../model/types";
import { useLeadsIntoTools } from "../store/useLeadsIntoTools";
import { useReloadOffer } from "../store/useReloadOffer";
import { useWorkspaceToolsActions } from "../store/useWorkspaceToolsActions";
import { useEnabledToolsState, useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { isUpdateFailure, useUnseenError, useUnseenRefusal } from "./useUnseenError";

type Shown = { failure: ToolsError; isRefusal: boolean };

/** A refused reload first: it answers what the user just asked, and no later failure may hide it. */
const useShownFailure = (): Shown | null => {
	const refusal = useUnseenRefusal();
	const error = useUnseenError();
	if (refusal) return { failure: refusal, isRefusal: true };
	return error && !isUpdateFailure(error) ? { failure: error, isRefusal: false } : null;
};

const useToolsLink = (): string | null => {
	const state = useEnabledToolsState();
	const currentCatalog = useApiUrlCreator().catalogName;
	const leadsIntoTools = useLeadsIntoTools();
	if (!state || !leadsIntoTools || currentCatalog === state.catalogName) return null;
	return state.links.catalog;
};

const explain = ({ failure, isRefusal }: Shown): string =>
	isRefusal && failure.code === "network" ? t("workspace-tools.reload-refused.network") : failure.message;

export const WorkspaceToolsErrorModal = () => {
	const shown = useShownFailure();
	const toolsLink = useToolsLink();
	const dismissError = useWorkspaceToolsStore((store) => store.dismissError);
	const dismissRefusal = useWorkspaceToolsStore((store) => store.dismissRefusal);
	const { reload, openLink } = useWorkspaceToolsActions();
	const reloadOffer = useReloadOffer(shown?.failure);
	if (!shown) return null;

	const close = () => (shown.isRefusal ? dismissRefusal() : dismissError(shown.failure.seq));
	// The primary action comes last; Close stays the default focus either way.
	const closeButton = (
		<AlertDialogCancel onClick={close} variant={reloadOffer === "primary" ? "outline" : "primary"}>
			{t("workspace-tools.error.close")}
		</AlertDialogCancel>
	);
	const { details } = shown.failure;

	return (
		<AlertDialog onOpenChange={(open) => !open && close()} open>
			<AlertDialogContent status="error">
				<div className="contents" data-testid="workspace-tools-error-modal">
					<AlertDialogHeader>
						<AlertDialogTitle>
							{t(
								shown.isRefusal
									? "workspace-tools.reload-refused.title"
									: "workspace-tools.error.title",
							)}
						</AlertDialogTitle>
						<AlertDialogDescription>{explain(shown)}</AlertDialogDescription>
					</AlertDialogHeader>
					{details && (
						<div className="article !bg-transparent min-w-0" data-testid="workspace-tools-error-details">
							<Note collapsed title={t("technical-details")} type={NoteType.hotfixes}>
								<CodeBlock>{details}</CodeBlock>
							</Note>
						</div>
					)}
					<AlertDialogFooter className="sm:flex-wrap sm:gap-y-2">
						{reloadOffer === "primary" && closeButton}
						{toolsLink && (
							<Button
								data-testid="workspace-tools-error-goto"
								onClick={() => {
									close();
									void openLink("catalog");
								}}
								variant="outline"
							>
								{t("workspace-tools.error.goto")}
							</Button>
						)}
						{reloadOffer && (
							<Button
								data-testid="workspace-tools-error-reload"
								onClick={() => {
									close();
									void reload();
								}}
								variant={reloadOffer === "primary" ? "primary" : "outline"}
							>
								{t("workspace-tools.reload.action")}
							</Button>
						)}
						{reloadOffer !== "primary" && closeButton}
					</AlertDialogFooter>
				</div>
			</AlertDialogContent>
		</AlertDialog>
	);
};
