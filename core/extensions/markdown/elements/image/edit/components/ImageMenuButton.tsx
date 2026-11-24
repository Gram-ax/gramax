import InputFile from "@components/Atoms/InputFile";
import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import t from "@ext/localization/locale/translate";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { type ChangeEvent, useCallback } from "react";
import createArticleImages from "../logic/createArticleImages";
import createImages from "../logic/createImages";

interface ImageMenuButtonProps {
	editor: Editor;
	fileName?: string;
	onSave?: () => void;
	onStart?: () => void;
}

const ImageMenuButton = ({ editor, fileName, onSave, onStart }: ImageMenuButtonProps) => {
	const articleProps = ArticlePropsService.value;
	// An editor over somebody else's content (the fixture playground) carries a service that cannot
	// write in its context; the global one is for when there is no context at all.
	const fallbackResourceService = ResourceService.value;
	const resourceService = getEditorContext(editor).resourceService ?? fallbackResourceService;

	const { disabled: actionDisabled, isActive } = ButtonStateService.useCurrentAction({ action: "image" });
	const disabled = actionDisabled || !editor;

	const onAbort = useCallback(() => {
		onSave?.();
	}, [onSave]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const onChange = useCallback(
		async (event: ChangeEvent<HTMLInputElement>) => {
			if (!editor) return;
			const insertImages = getEditorContext(editor).hasTitle === false ? createImages : createArticleImages;
			await insertImages(
				[...event.currentTarget.files],
				editor.view,
				fileName || articleProps?.fileName,
				resourceService,
			);
			event.target.value = "";
			onSave?.();
		},
		[editor, fileName, articleProps?.fileName, resourceService, onSave],
	);

	if (disabled) {
		return (
			<DropdownMenuRadioGroup value={isActive ? "image" : undefined}>
				<DropdownMenuRadioItem disabled={disabled} value="image">
					<div className="flex flex-row items-center gap-2 w-full" data-qa="qa-edit-menu-image">
						<Icon icon="image" />
						{t("image")}
					</div>
				</DropdownMenuRadioItem>
			</DropdownMenuRadioGroup>
		);
	}

	return (
		<DropdownMenuRadioGroup value={isActive ? "image" : undefined}>
			<DropdownMenuRadioItem
				className="relative flex flex-row items-center gap-2 whitespace-nowrap"
				disabled={disabled}
				onSelect={(e) => {
					e.preventDefault();
					onStart?.();
				}}
				value="image"
			>
				<InputFile
					accept="image/*"
					className="flex flex-row items-center w-full cursor-pointer"
					multiple
					onAbort={onAbort}
					onChange={onChange}
				>
					<div className="flex flex-row items-center gap-2 w-full" data-qa="qa-edit-menu-image">
						<Icon icon="image" />
						{t("image")}
					</div>
				</InputFile>
			</DropdownMenuRadioItem>
		</DropdownMenuRadioGroup>
	);
};

export default ImageMenuButton;
