import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import {
	ProviderPickerItem,
	ProviderPickerLoading,
} from "@ext/articleProvider/components/ProviderPicker/ProviderPickerItem";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import t from "@ext/localization/locale/translate";
import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import { WorkspaceToolsPicker } from "@ext/workspaceTools/components"; // workspace-tools seam
import type { Editor } from "@tiptap/core";
import {
	DropdownEmpty,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSearchItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	useSearchableMenu,
} from "@ui-kit/Dropdown";
import { GlassToolbarIcon, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";
import { useCallback, useMemo, useState } from "react";

interface FragmentLinkMenuButtonProps {
	editor: Editor;
}

const FragmentLinkMenuButton = ({ editor }: FragmentLinkMenuButtonProps) => {
	const { disabled, isActive } = ButtonStateService.useCurrentAction({ mark: "fragment-link" });
	const [isOpen, setIsOpen] = useState(false);
	const [fragmentsList, setFragmentsList] = useState<ProviderItemProps[]>([]);

	const { call: getFragments, status } = useApi<ProviderItemProps[]>({
		url: (api) => api.getArticleListInGramaxDir("fragment"),
		onDone: (data) => setFragmentsList(data),
		parse: "json",
	});

	const { search, setSearch, contentRef, inputRef, handleContentKeyDown, handleInputKeyDown, filterItems } =
		useSearchableMenu();

	const onItemSelect = useCallback(
		(fragment: FragmentReference) => {
			if (!editor || editor.isDestroyed) return;
			editor.chain().focus().setFragmentLink(fragment).run();
			setSearch("");
			setIsOpen(false);
		},
		[editor, setSearch],
	);

	const onOpenChange = useCallback(
		(open: boolean) => {
			if (!open) {
				setSearch("");
				setIsOpen(false);
				return;
			}

			if (isActive) {
				if (!editor || editor.isDestroyed) return;
				editor.chain().focus().unsetFragmentLink().run();
				return;
			}

			if (status !== RequestStatus.Loading) void getFragments();
			setIsOpen(true);
		},
		[isActive, editor, status, getFragments, setSearch],
	);

	const onCloseAutoFocus = useCallback((event: Event) => {
		event.preventDefault();
	}, []);

	const filteredFragments = useMemo(
		() => filterItems(fragmentsList.map((fragment) => ({ ...fragment, label: fragment.title }))),
		[fragmentsList, filterItems],
	);

	const isReady = status === RequestStatus.Ready;
	const hasFragments = fragmentsList.length > 0;

	return (
		<DropdownMenu modal={false} onOpenChange={onOpenChange} open={isOpen}>
			<DropdownMenuTrigger asChild>
				<GlassToolbarToggleButton
					active={isActive || isOpen}
					data-qa="fragment-link-button"
					disabled={disabled}
					disabledReason={t("disabled-reason.editor-not-applicable")}
					tooltipHidden={isOpen}
					tooltipText={t("fragment-link")}
				>
					<GlassToolbarIcon icon="square-dashed-bottom" />
				</GlassToolbarToggleButton>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				alignOffset={-18}
				className="flex w-72 max-h-[min(22rem,60vh)] flex-col"
				onCloseAutoFocus={onCloseAutoFocus}
				onKeyDown={handleContentKeyDown}
				ref={contentRef}
				side="top"
				sideOffset={8}
			>
				<DropdownMenuSearchItem
					onChange={(e) => setSearch(e.target.value)}
					onClick={(e) => e.stopPropagation()}
					onKeyDown={handleInputKeyDown}
					placeholder={`${t("find2")} ${t("fragment").toLowerCase()}`}
					ref={inputRef}
					value={search}
				/>
				<DropdownMenuSeparator />
				{/* workspace-tools seam */}
				<WorkspaceToolsPicker
					catalogEmpty={isReady && !hasFragments}
					catalogItems={
						!isReady ? (
							<ProviderPickerLoading />
						) : !hasFragments ? (
							<DropdownMenuItem disabled>{t("workspace-tools.none.fragment")}</DropdownMenuItem>
						) : filteredFragments.length === 0 ? (
							<DropdownEmpty>{t("list.no-results-found")}</DropdownEmpty>
						) : (
							filteredFragments.map((fragment) => (
								<ProviderPickerItem
									key={fragment.id}
									onSelect={() => onItemSelect({ id: fragment.id })}
									title={fragment.title || t("fragments-panel-untitled")}
								/>
							))
						)
					}
					catalogNotFound={isReady && hasFragments && filteredFragments.length === 0}
					onSelect={(ref) => onItemSelect(ref)}
					query={search}
					type="fragment"
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default FragmentLinkMenuButton;
