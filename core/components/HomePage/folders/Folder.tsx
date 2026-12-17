import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { ActionCard, CardFolder, CardMenuTrigger, CardSubTitle, CardTitle } from "@ui-kit/Card";
import { ConfirmMenuItem, type ConfirmOptions } from "@ui-kit/ConfirmPopover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Input } from "@ui-kit/Input";
import { type CSSProperties, memo, useEffect, useRef, useState } from "react";
import type { HomeFolder } from "../utils/homeLayoutTypes";
import { normalizeTitle } from "../utils/normalizeTitle";
import { FolderCatalogThumbs } from "./FolderCatalogThumbs";

export interface FolderMenuAction {
	key: string;
	label: string;
	onClick: () => void;
	confirmation?: ConfirmOptions;
	type?: "danger";
}

interface FolderProps {
	folder: HomeFolder;
	linkByName: Record<string, CatalogLink>;
	style?: CSSProperties;
	className?: string;
	isRenaming?: boolean;
	onTitleChange?: (title: string) => void;
	onRenameBlur?: () => void;
	menuActions?: FolderMenuAction[];
}

interface FolderMenuProps {
	actions: FolderMenuAction[];
}

const FolderMenu = ({ actions }: FolderMenuProps) => {
	const [isMenuOpen, setIsMenuOpen] = useState(false);

	return (
		<DropdownMenu onOpenChange={setIsMenuOpen}>
			<div
				className={cn(
					"pointer-events-none absolute right-0 top-1.5 flex items-center bg-inherit pl-6 pr-px opacity-0 transition-opacity duration-150 motion-reduce:transition-none [mask-image:linear-gradient(to_right,transparent,black_1.5rem)] group-hover/card:opacity-100 group-focus-within/card:opacity-100 touch:opacity-100",
					isMenuOpen && "opacity-100",
				)}
			>
				<DropdownMenuTrigger asChild>
					<CardMenuTrigger
						aria-label={t("more-actions")}
						className="static pointer-events-auto"
						onClick={(e) => e.stopPropagation()}
						onPointerDown={(e) => e.stopPropagation()}
					/>
				</DropdownMenuTrigger>
			</div>
			<DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
				{actions.map((action) => (
					<ConfirmMenuItem
						confirm={action.confirmation}
						key={action.key}
						onClick={(e) => e.stopPropagation()}
						onConfirm={action.onClick}
						type={action.type}
					>
						{action.label}
					</ConfirmMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

const Folder = ({
	folder,
	linkByName,
	style,
	className,
	isRenaming,
	onTitleChange,
	onRenameBlur,
	menuActions,
}: FolderProps) => {
	const title = folder.title || t("new-section");
	const showMenu = !isRenaming && menuActions && menuActions.length > 0;

	const inputRef = useRef<HTMLInputElement>(null);
	const renameCancelled = useRef(false);
	const [draft, setDraft] = useState(folder.title);

	useEffect(() => {
		if (!isRenaming) return;
		setDraft(folder.title);
		const id = setTimeout(() => {
			inputRef.current?.focus();
			inputRef.current?.select();
		}, 0);
		return () => clearTimeout(id);
	}, [isRenaming, folder.title]);

	const handleBlur = () => {
		const next = normalizeTitle(draft);
		if (!renameCancelled.current && next && next !== folder.title) onTitleChange?.(next);
		renameCancelled.current = false;
		onRenameBlur?.();
	};

	return (
		<CardFolder className="h-[132px]" data-folder={folder.id}>
			<ActionCard className={cn("h-full gap-2", className)}>
				{isRenaming ? (
					<CardTitle asChild>
						<Input
							aria-label={t("folder-title")}
							className="w-full"
							onBlur={handleBlur}
							onChange={(e) => setDraft(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Escape") {
									renameCancelled.current = true;
									e.currentTarget.blur();
								} else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
									e.currentTarget.blur();
								}
							}}
							ref={inputRef}
							value={draft}
							variant="plain"
						/>
					</CardTitle>
				) : (
					<CardTitle className="truncate" style={style}>
						{title}
					</CardTitle>
				)}
				{!isRenaming && folder.description && (
					<CardSubTitle className="truncate">{folder.description}</CardSubTitle>
				)}
				<FolderCatalogThumbs folder={folder} linkByName={linkByName} />
				{showMenu && <FolderMenu actions={menuActions} />}
			</ActionCard>
		</CardFolder>
	);
};

/** Memoized for the same reason as `Card`: each thumb inside resolves a catalog logo through its own image hook. */
export default memo(Folder);
