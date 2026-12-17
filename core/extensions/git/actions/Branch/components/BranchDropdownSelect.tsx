import Date from "@components/Atoms/Date";
import { cn } from "@core-ui/utils/cn";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuEmptyItem,
	DropdownMenuItem,
	DropdownMenuSearchItem,
	DropdownMenuSeparator,
	DropdownMenuSkeletonItem,
	DropdownMenuTrigger,
	useSearchableMenu,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactNode, useMemo, useState } from "react";

type BranchOption = {
	name: string;
	author?: string;
	date?: string;
};

const inlineTriggerClassName =
	"inline-flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md px-1 text-left text-sm transition-colors motion-reduce:transition-none hover:bg-secondary-bg-hover focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50";

type BranchDropdownSelectProps = {
	value: string;
	options: BranchOption[];
	placeholder: string;
	searchPlaceholder: string;
	notFoundText: string;
	emptyText: string;
	isLoading?: boolean;
	disabled?: boolean;
	/** Shown above the search, e.g. what choosing a branch will do. */
	note?: ReactNode;
	/** Of the trigger, which fills the row unless told otherwise. */
	className?: string;
	onChange: (value: string) => void;
};

export const BranchDropdownSelect = ({
	value,
	options,
	placeholder,
	searchPlaceholder,
	notFoundText,
	emptyText,
	isLoading,
	disabled,
	note,
	className,
	onChange,
}: BranchDropdownSelectProps) => {
	const [open, setOpen] = useState(false);
	const { search, setSearch, contentRef, inputRef, handleContentKeyDown, handleInputKeyDown, filterItems } =
		useSearchableMenu();

	const filtered = useMemo(
		() => filterItems(options.map((option) => ({ ...option, label: option.name }))),
		[filterItems, options],
	);

	return (
		<DropdownMenu
			modal={false}
			onOpenChange={(nextOpen) => {
				setOpen(nextOpen);
				if (!nextOpen) setSearch("");
			}}
			open={open}
		>
			<DropdownMenuTrigger asChild disabled={disabled}>
				<button aria-expanded={open} className={cn(inlineTriggerClassName, className)} type="button">
					<TextOverflowTooltip className={value ? "font-semibold" : "font-normal text-muted"}>
						{value || placeholder}
					</TextOverflowTooltip>
					<Icon className="shrink-0 text-muted" icon="chevron-down" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className="w-64"
				onCloseAutoFocus={(event) => event.preventDefault()}
				onKeyDown={options.length ? handleContentKeyDown : undefined}
				ref={contentRef}
			>
				{note && <p className="px-2 py-1 text-xs text-muted">{note}</p>}
				{isLoading ? (
					<>
						<DropdownMenuSkeletonItem />
						<DropdownMenuSkeletonItem />
						<DropdownMenuSkeletonItem />
					</>
				) : options.length ? (
					<>
						<DropdownMenuSearchItem
							onChange={(event) => setSearch(event.target.value)}
							onClick={(event) => event.stopPropagation()}
							onKeyDown={handleInputKeyDown}
							placeholder={searchPlaceholder}
							ref={inputRef}
							value={search}
						/>
						<DropdownMenuSeparator />
						{filtered.length ? (
							<ScrollShadowContainer className="max-h-56">
								{filtered.map((option) => (
									<DropdownMenuItem
										key={option.name}
										onSelect={() => onChange(option.name)}
										textValue={option.name}
									>
										<div className="flex min-w-0 flex-1 flex-col">
											<TextOverflowTooltip className="text-sm">{option.name}</TextOverflowTooltip>
											{(option.author || option.date) && (
												<span className="flex min-w-0 items-center gap-1 text-xs text-muted">
													{option.author && (
														<TextOverflowTooltip>{option.author}</TextOverflowTooltip>
													)}
													{option.author && option.date && <span>·</span>}
													{option.date && <Date className="shrink-0" date={option.date} />}
												</span>
											)}
										</div>
										{option.name === value && <Icon className="shrink-0" icon="check" />}
									</DropdownMenuItem>
								))}
							</ScrollShadowContainer>
						) : (
							<DropdownMenuEmptyItem>{notFoundText}</DropdownMenuEmptyItem>
						)}
					</>
				) : (
					<DropdownMenuEmptyItem className="whitespace-normal">{emptyText}</DropdownMenuEmptyItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
