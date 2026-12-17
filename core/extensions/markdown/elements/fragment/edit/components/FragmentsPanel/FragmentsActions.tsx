import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import EditMarkdownTrigger from "@ext/article/actions/EditMarkdownTrigger";
import t from "@ext/localization/locale/translate";
import type { FragmentAlreadyUseWarnProps } from "@ext/markdown/elements/fragment/edit/components/FragmentAlreadyUseWarn";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import FragmentUsages from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentUsages";
import { useCloseCustomArticleView } from "@ext/materialUsages/logic/useCloseCustomArticleView";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { PanelListItemActionsTrigger } from "@ui-kit/FloatingPanel";
import { Icon } from "@ui-kit/Icon";
import type { FragmentListItem } from "./types/constants";

type FragmentsActionsProps = {
	fragment: FragmentListItem;
	onRefresh: () => Promise<FragmentListItem[]>;
};

export const FragmentsActions = ({ fragment, onRefresh }: FragmentsActionsProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const { selectedID } = FragmentService.value;
	const closeCustomArticleView = useCloseCustomArticleView();

	const loadContent = async () => {
		const response = await FetchService.fetch(apiUrlCreator.getFileContentInGramaxDir(fragment.id, "fragment"));
		if (response.ok) return await response.json();
	};

	const saveContent = async (content: string) => {
		await FetchService.fetch(
			apiUrlCreator.updateFileInGramaxDir(fragment.id, "fragment"),
			JSON.stringify({ content }),
		);
		await FragmentUpdateService.updateContent(fragment.id, apiUrlCreator);
		await onRefresh();
	};

	const confirmDelete = () =>
		new Promise<boolean>((resolve) => {
			ModalToOpenService.setValue<FragmentAlreadyUseWarnProps>(ModalToOpen.FragmentAlreadyUseWarn, {
				fragmentId: fragment.id,
				onClose: () => {
					resolve(false);
					ModalToOpenService.resetValue();
				},
				onSubmit: () => {
					resolve(true);
					ModalToOpenService.resetValue();
				},
			});
		});

	const deleteFragment = async () => {
		if (!(await confirmDelete())) return;

		await FetchService.fetch(apiUrlCreator.removeFileInGramaxDir(fragment.id, "fragment"));
		if (selectedID === fragment.id) {
			void FetchService.fetch(apiUrlCreator.clearArticlesContentWithFragment(fragment.id));
			FragmentService.closeItem();
		}
		FragmentUpdateService.clearContent(fragment.id);
		await onRefresh();
	};

	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<PanelListItemActionsTrigger aria-label={t("actions")} />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				<EditMarkdownTrigger
					isCurrentItem
					isTemplate={false}
					loadContent={loadContent}
					saveContent={saveContent}
				/>
				<FragmentUsages
					fragmentId={fragment.id}
					isSubmenu
					onSelect={closeCustomArticleView}
					trigger={
						<>
							<Icon icon="file-symlink" />
							{t("view-usage")}
						</>
					}
				/>
				<DropdownMenuItem onSelect={() => void deleteFragment()} type="danger">
					<Icon icon="trash" />
					{t("delete")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
