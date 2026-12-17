import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import t from "@ext/localization/locale/translate";
import { QuestionConditionButton } from "@ext/markdown/elements/question/edit/components/ConditionPopover";
import { QuestionSettingsButton } from "@ext/markdown/elements/question/edit/components/settings/QuestionSettings";
import type { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import { GlassToolbarButton, GlassToolbarIcon, GlassToolbarTriggerChevron } from "@ui-kit/GlassToolbar";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { getMultipleLabel, MENU_TYPES, type MenuType } from "../logic/questionTypeMenu";
import { getQuestionTypeControls } from "./getQuestionTypeControls";
import { QuestionTypeLabel } from "./QuestionTypeLabel";

interface QuestionActionsProps {
	node: Node;
	editor: Editor;
	getPos: () => number;
}

const QuestionTypeMenu = (props: QuestionActionsProps) => {
	const controls = getQuestionTypeControls({ ...props, focusOnSelect: true });
	const typeTooltip = t("editor.question.types.name");

	return (
		<DropdownMenu modal={false}>
			<Tooltip>
				<TooltipTrigger asChild>
					<DropdownMenuTrigger asChild>
						<GlassToolbarTriggerChevron aria-label={typeTooltip}>
							<GlassToolbarIcon icon="type" />
						</GlassToolbarTriggerChevron>
					</DropdownMenuTrigger>
				</TooltipTrigger>
				<TooltipContent>{typeTooltip}</TooltipContent>
			</Tooltip>
			<ComponentVariantProvider variant="glass">
				<DropdownMenuContent>
					<DropdownMenuRadioGroup
						indicatorIconPosition="end"
						onValueChange={(value) => controls.selectType(value as MenuType)}
						value={controls.menuType}
					>
						{MENU_TYPES.map((item) => (
							<DropdownMenuRadioItem key={item.value} value={item.value}>
								<QuestionTypeLabel item={item} />
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
					{controls.canToggleMultiple && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuCheckboxItem
								checked={controls.multiple}
								onCheckedChange={() => controls.setMultiple(!controls.multiple)}
								onSelect={(event) => event.preventDefault()}
							>
								{getMultipleLabel(controls.type)}
							</DropdownMenuCheckboxItem>
						</>
					)}
					{controls.canToggleRange && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuCheckboxItem
								checked={controls.range}
								onCheckedChange={() => controls.setRange(!controls.range)}
								onSelect={(event) => event.preventDefault()}
							>
								{t("editor.question.range")}
							</DropdownMenuCheckboxItem>
						</>
					)}
				</DropdownMenuContent>
			</ComponentVariantProvider>
		</DropdownMenu>
	);
};

const PinnedButton = ({ node, getPos, editor }: QuestionActionsProps) => {
	const shuffleQuestions = useArticlePropsStore((store) => !!store.data.quiz?.shuffleQuestions);
	if (!shuffleQuestions) return null;

	const pinned = !!node.attrs.pinned;
	const tooltip = t("editor.question.pinned");
	const toggle = () => {
		if (editor.isDestroyed) return;
		editor
			.chain()
			.setQuestionSettings({ pinned: pinned ? null : true }, getPos())
			.run();
	};

	return (
		<GlassToolbarButton
			aria-label={tooltip}
			aria-pressed={pinned}
			data-state={pinned ? "on" : "off"}
			onClick={toggle}
			tooltipText={tooltip}
		>
			<GlassToolbarIcon icon="pin" />
		</GlassToolbarButton>
	);
};

const QuestionActions = ({ node, getPos, editor }: QuestionActionsProps) => {
	const requiredTooltip = t("editor.question.required");

	const setRequired = () => {
		if (editor.isDestroyed) return;
		editor
			.chain()
			.focus(getPos() + 1)
			.setQuestionRequired(!node.attrs.required)
			.run();
	};

	return (
		<>
			<GlassToolbarButton
				aria-label={requiredTooltip}
				aria-pressed={node.attrs.required}
				data-state={node.attrs.required ? "on" : "off"}
				onClick={setRequired}
				tooltipText={requiredTooltip}
			>
				<GlassToolbarIcon icon="check" />
			</GlassToolbarButton>
			<PinnedButton editor={editor} getPos={getPos} node={node} />
			<QuestionTypeMenu editor={editor} getPos={getPos} node={node} />
			<QuestionSettingsButton editor={editor} getPos={getPos} node={node} />
			<QuestionConditionButton editor={editor} getPos={getPos} showIf={node.attrs.showIf} />
		</>
	);
};

export default QuestionActions;
