import { formatLinksCount } from "@ext/conditions/logic/formatLinksCount";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { MenuItem } from "@ui-kit/MenuItem";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useId, useRef, useState } from "react";

export interface ConditionLinkItem {
	key: string;
	icon: IconCode;
	title: string;
	description?: string;
	actionLabel: string;
}

interface ConditionLinksPopoverProps {
	items: readonly ConditionLinkItem[];
	onSelect: (item: ConditionLinkItem) => void;
	onOpenChange?: (open: boolean) => void;
}

const LinkRow = ({ item, onClick }: { item: ConditionLinkItem; onClick: () => void }) => (
	<li className="m-0 list-none p-0">
		<MenuItem
			animateIcons
			aria-label={`${item.actionLabel}: ${item.title}`}
			className="min-w-0 cursor-pointer gap-2 px-2 py-1.5"
			onClick={onClick}
			onKeyDown={(event) => {
				if (event.key !== "Enter" && event.key !== " ") return;
				event.preventDefault();
				onClick();
			}}
			role="button"
			tabIndex={0}
		>
			<Icon className="text-muted shrink-0" icon={item.icon} />
			<span className="flex min-w-0 flex-1 flex-col">
				<TextOverflowTooltip className="block text-sm font-normal">{item.title}</TextOverflowTooltip>
				{item.description && (
					<TextOverflowTooltip className="text-muted block text-xs">{item.description}</TextOverflowTooltip>
				)}
			</span>
		</MenuItem>
	</li>
);

export const ConditionLinksPopover = ({ items, onSelect, onOpenChange }: ConditionLinksPopoverProps) => {
	const [open, setOpenState] = useState(false);

	const setOpen = (next: boolean) => {
		setOpenState(next);
		onOpenChange?.(next);
	};
	const selected = useRef<ConditionLinkItem | null>(null);
	const titleId = useId();

	if (!open && !items.length) return null;

	const select = (item: ConditionLinkItem) => {
		selected.current = item;
		setOpen(false);
	};

	return (
		<Popover modal={false} onOpenChange={setOpen} open={open}>
			<Tooltip>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<Button
							aria-label={t("conditions.links.shows-aria", { items: formatLinksCount(items.length) })}
							className="text-muted hover:text-primary-fg h-6 shrink-0 gap-1 px-1.5 text-xs font-normal"
							contentEditable={false}
							size="xs"
							variant="text"
						>
							<Icon icon="git-fork" />
							{t("conditions.links.shows", { count: items.length })}
						</Button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent>{t("conditions.links.title")}</TooltipContent>
			</Tooltip>
			<ComponentVariantProvider variant="glass">
				<PopoverContent
					align="end"
					className="w-[320px] max-w-[calc(100vw-2rem)]"
					onCloseAutoFocus={(event) => {
						const item = selected.current;
						if (!item) return;
						selected.current = null;
						event.preventDefault();
						onSelect(item);
					}}
				>
					<span className="text-muted block px-2 pt-1 pb-1.5 text-xs font-medium" id={titleId}>
						{t("conditions.links.title")}
					</span>
					{items.length ? (
						<ul aria-labelledby={titleId} className="m-0 flex list-none flex-col p-0">
							{items.map((item) => (
								<LinkRow item={item} key={item.key} onClick={() => select(item)} />
							))}
						</ul>
					) : (
						<p className="text-muted px-2 py-1 text-sm">{t("conditions.links.empty")}</p>
					)}
				</PopoverContent>
			</ComponentVariantProvider>
		</Popover>
	);
};
