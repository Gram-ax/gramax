import t from "@ext/localization/locale/translate";
import type { ReactWidgetDecorationProps } from "@tiptap/react";
import { FadeReveal } from "@ui-kit/Animate";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useState } from "react";
import { MENU_TYPES, type MenuType, toQuestionType } from "../logic/questionTypeMenu";
import { QuestionTypeLabel } from "./QuestionTypeLabel";

export const QuestionInsertHandle = ({ editor, getPos }: ReactWidgetDecorationProps) => {
	const [open, setOpen] = useState(false);
	const label = t("editor.question.add");

	const insert = (value: MenuType) => {
		const pos = getPos();
		if (!editor || editor.isDestroyed || pos === undefined) return;
		editor.chain().insertQuestionAt(pos, toQuestionType(value)).focus().run();
	};

	return (
		<div className="relative h-0" contentEditable={false}>
			<div className="group absolute inset-x-0 bottom-0 z-10 flex h-4 items-center justify-center">
				<FadeReveal
					className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-secondary-border"
					isVisible={open}
					revealOnGroupInteraction
				/>
				<FadeReveal className="relative" isVisible={open} revealOnGroupInteraction>
					<DropdownMenu modal={false} onOpenChange={setOpen}>
						<DropdownMenuTrigger asChild>
							<button
								aria-label={label}
								className="flex size-8 items-center justify-center rounded-full border border-secondary-border bg-secondary-bg text-muted outline-hidden transition-colors hover:border-primary-border hover:text-primary-fg focus-visible:border-primary-border focus-visible:text-primary-fg motion-reduce:transition-none"
								type="button"
							>
								<Icon className="size-4" icon="plus" />
							</button>
						</DropdownMenuTrigger>
						<ComponentVariantProvider variant="glass">
							<DropdownMenuContent>
								{MENU_TYPES.map((item) => (
									<DropdownMenuItem key={item.value} onSelect={() => insert(item.value)}>
										<QuestionTypeLabel item={item} />
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</ComponentVariantProvider>
					</DropdownMenu>
				</FadeReveal>
			</div>
		</div>
	);
};
