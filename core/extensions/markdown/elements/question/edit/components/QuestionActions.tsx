import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import t from "@ext/localization/locale/translate";
import { QuestionConditionButton } from "@ext/markdown/elements/question/edit/components/ConditionPopover";
import { QuestionSettingsButton } from "@ext/markdown/elements/question/edit/components/settings/QuestionSettings";
import {
	canToggleMultiple,
	isAnswerOptions,
	isMultiple,
	isSignedInOnly,
	supportsRange,
} from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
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
import { Icon, type IconCode } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

interface QuestionActionsProps {
	node: Node;
	editor: Editor;
	getPos: () => number;
}

type MenuType = "options" | Exclude<QuestionType, "one" | "many">;

const MENU_TYPES: { value: MenuType; icon: IconCode; label: () => string }[] = [
	{ value: "options", icon: "list-todo", label: () => t("editor.question.types.options") },
	{ value: "select", icon: "square-chevron-down", label: () => t("editor.question.types.select") },
	{ value: "text", icon: "text-cursor-input", label: () => t("editor.question.types.text") },
	{ value: "number", icon: "hash", label: () => t("editor.question.types.number") },
	{ value: "scale", icon: "ellipsis", label: () => t("editor.question.types.scale") },
	{ value: "rating", icon: "star", label: () => t("editor.question.types.rating") },
	{ value: "ranking", icon: "arrow-up-down", label: () => t("editor.question.types.ranking") },
	{ value: "matrix", icon: "grid-3x3", label: () => t("editor.question.types.matrix") },
	{ value: "slider", icon: "sliders-horizontal", label: () => t("editor.question.types.slider") },
	{ value: "date", icon: "calendar-days", label: () => t("editor.question.types.date") },
	{ value: "user", icon: "user-round", label: () => t("editor.question.types.user") },
];

const toMenuType = (type: QuestionType): MenuType => (isAnswerOptions(type) ? "options" : type);

const toQuestionType = (value: MenuType): QuestionType => (value === "options" ? "one" : value);

const SignedInOnlyHint = () => (
	<Tooltip>
		<TooltipTrigger asChild>
			<span className="inline-flex text-muted">
				<Icon icon="info" />
			</span>
		</TooltipTrigger>
		<TooltipContent>{t("editor.question.types.user-signed-in-only")}</TooltipContent>
	</Tooltip>
);

const QuestionTypeMenu = ({ node, getPos, editor }: QuestionActionsProps) => {
	const type = node.attrs.type as QuestionType;
	const multiple = isMultiple(type, node.attrs.multiple);
	const range = !!node.attrs.range;
	const typeTooltip = t("editor.question.types.name");

	const run = (apply: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
		if (!editor || editor.isDestroyed) return;
		apply(editor.chain().focus(getPos() + 1)).run();
	};

	const toggle = (apply: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
		if (!editor || editor.isDestroyed) return;
		apply(editor.chain().setTextSelection(getPos() + 2)).run();
	};

	const selectType = (value: MenuType) => {
		if (value === toMenuType(type)) return;
		run((chain) => chain.setQuestionType(toQuestionType(value)));
	};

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
				<TooltipContent sideOffset={2}>{typeTooltip}</TooltipContent>
			</Tooltip>
			<ComponentVariantProvider variant="glass">
				<DropdownMenuContent>
					<DropdownMenuRadioGroup
						indicatorIconPosition="end"
						onValueChange={(value) => selectType(value as MenuType)}
						value={toMenuType(type)}
					>
						{MENU_TYPES.map((item) => (
							<DropdownMenuRadioItem key={item.value} value={item.value}>
								<Icon icon={item.icon} />
								{item.label()}
								{isSignedInOnly(toQuestionType(item.value)) && <SignedInOnlyHint />}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
					{canToggleMultiple(type) && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuCheckboxItem
								checked={multiple}
								onCheckedChange={() => toggle((chain) => chain.setQuestionMultiple(!multiple))}
								onSelect={(event) => event.preventDefault()}
							>
								{t(
									type === "user"
										? "editor.question.multiple.user"
										: "editor.question.multiple.answers",
								)}
							</DropdownMenuCheckboxItem>
						</>
					)}
					{supportsRange(type) && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuCheckboxItem
								checked={range}
								onCheckedChange={() => toggle((chain) => chain.setQuestionRange(!range))}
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
		if (!editor || editor.isDestroyed) return;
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
		if (!editor || editor.isDestroyed) return;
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
