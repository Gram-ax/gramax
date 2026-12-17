import Link from "@components/Atoms/Link";
import { useRouter } from "@core/Api/useRouter";
import Url from "@core-ui/ApiServices/Types/Url";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import {
	type MaterialUsagesState,
	useMaterialUsages,
} from "@ext/markdown/elements/fragment/edit/components/Tab/useMaterialUsages";
import {
	getMaterialUsageFromUrl,
	highlightMaterialUsage,
	materialUsagePathname,
} from "@ext/materialUsages/logic/highlightMaterialUsage";
import type {
	MaterialIdentity,
	MaterialReference,
	MaterialUsageFailedCatalog,
	MaterialUsageItem,
	MaterialUsageQuery,
	MaterialUsageRequest,
} from "@ext/serach/Searcher";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
	useDropdownMenuOpen,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useEffect, useRef, useState } from "react";

export interface FragmentUsagesItemProps {
	pathname: string;
	title: string;
}

type FragmentUsagesProps = {
	trigger: JSX.Element;
	isSubmenu?: boolean;
	onSelect?: () => void;
} & (
	| { fragmentId: string }
	| { material: MaterialIdentity; selectionReference: MaterialReference; coverage: MaterialUsageQuery["coverage"] }
);

const catalogLabel = (catalog: MaterialUsageItem["catalog"], catalogs: MaterialUsageItem["catalog"][]) => {
	const title = catalog.title || catalog.name;
	return catalogs.some((other) => other.name !== catalog.name && (other.title || other.name) === title)
		? `${title} (${catalog.name})`
		: title;
};

const UsageStatus = ({
	state,
	kind,
	local,
}: {
	state: MaterialUsagesState;
	kind: MaterialIdentity["kind"];
	local: boolean;
}) => {
	const { status, groups } = state;
	const hasUsages = groups.some((group) => group.items.length);
	const loading = status === "loading" || status === "idle";
	if (status === "complete" && hasUsages) return null;
	return (
		<div
			aria-live="polite"
			className="px-2 py-1.5 text-sm font-normal text-muted [overflow-wrap:anywhere]"
			role="status"
		>
			{loading && (
				<div className="flex items-center gap-2">
					<Loader className="shrink-0 p-0" size="md" />
					<span>{t("material-usages.loading")}</span>
				</div>
			)}
			{status === "complete" && (
				<>
					<div>{t(kind === "template" ? "template-no-usages" : "fragment-no-usages")}</div>
					{local && <div className="mt-1 text-xs">{t("material-usages.local-empty-body")}</div>}
				</>
			)}
			{status === "partial" && (
				<>
					<div className="flex items-start gap-2 text-status-warning-fg">
						<Icon className="shrink-0" icon="triangle-alert" />
						{t("material-usages.partial")}
					</div>
					<div className="mt-1 text-xs">{t("material-usages.partial-body")}</div>
				</>
			)}
		</div>
	);
};

const UsageGroup = ({
	group,
	label,
	workspacePath,
	onSelect,
}: {
	group: MaterialUsagesState["groups"][number];
	label: string;
	workspacePath: string;
	onSelect: (item: MaterialUsageItem) => void;
}) => {
	const pathsByTitle = new Map<string, string>();
	const duplicateTitles = new Set<string>();
	for (const { article } of group.items) {
		const previousPath = pathsByTitle.get(article.title);
		if (previousPath && previousPath !== article.path) duplicateTitles.add(article.title);
		pathsByTitle.set(article.title, article.path);
	}
	return (
		<DropdownMenuGroup aria-label={label}>
			<DropdownMenuLabel className="text-sm font-semibold">
				<TextOverflowTooltip tooltipClassName="[overflow-wrap:anywhere]">{label}</TextOverflowTooltip>
			</DropdownMenuLabel>
			{group.items.map((item) => {
				const { article, catalog } = item;
				const path = article.path.startsWith(`${catalog.name}/`)
					? article.path.slice(catalog.name.length + 1)
					: article.path;
				const title = article.title || path;
				const duplicateTitle = article.title && duplicateTitles.has(article.title);
				return (
					<DropdownMenuItem
						asChild
						key={JSON.stringify([catalog.name, article.path, article.language])}
						onSelect={() => onSelect(item)}
						textValue={`${title} ${path} ${article.language}`}
					>
						<Link
							className="min-w-0 font-normal"
							href={Url.from({
								pathname: article.pathname,
								query: { materialUsage: JSON.stringify({ ...item.target, workspacePath }) },
							})}
						>
							<span className="flex min-w-0 flex-1 flex-col">
								<TextOverflowTooltip className="block" tooltipClassName="[overflow-wrap:anywhere]">
									{title}
								</TextOverflowTooltip>
								{duplicateTitle && (
									<TextOverflowTooltip
										className="block text-xs text-muted"
										tooltipClassName="[overflow-wrap:anywhere]"
									>
										{path}
									</TextOverflowTooltip>
								)}
							</span>
							{article.language !== "none" && (
								<abbr
									className="shrink-0 text-xs text-muted no-underline"
									title={t(`language.${ContentLanguage[article.language]}`)}
								>
									<span aria-hidden="true">{article.language.toUpperCase()}</span>
									<span className="sr-only">
										{t(`language.${ContentLanguage[article.language]}`)}
									</span>
								</abbr>
							)}
						</Link>
					</DropdownMenuItem>
				);
			})}
		</DropdownMenuGroup>
	);
};

const UncheckedCatalog = ({
	catalog,
	label,
	onSelect,
}: {
	catalog: MaterialUsageFailedCatalog;
	label: string;
	onSelect: () => void;
}) => {
	const reason = catalog.diagnostic?.reason ?? "unknown";
	const articles = catalog.diagnostic?.articles ?? [];
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<DropdownMenuItem asChild onSelect={onSelect} textValue={label}>
					<Link className="min-w-0 font-normal" href={Url.from({ pathname: catalog.pathname })}>
						<Icon className="shrink-0 text-status-warning-fg" icon="triangle-alert" />
						<span className="min-w-0 truncate">{label}</span>
					</Link>
				</DropdownMenuItem>
			</TooltipTrigger>
			<TooltipContent className="text-xs font-normal [overflow-wrap:anywhere]">
				<div className="mb-1 font-semibold">{label}</div>
				<div>{t(`material-usages.failure.${reason}.reason`)}</div>
				{articles.length > 0 && (
					<ul className="my-1 list-disc pl-4">
						{articles.slice(0, 3).map((article) => (
							<li key={article.pathname}>{article.title || article.pathname}</li>
						))}
						{articles.length > 3 && (
							<li>{t("material-usages.more-articles", { count: articles.length - 3 })}</li>
						)}
					</ul>
				)}
				<div className="mt-1">{t(`material-usages.failure.${reason}.action`)}</div>
			</TooltipContent>
		</Tooltip>
	);
};

const FragmentUsages = (props: FragmentUsagesProps) => {
	const { trigger, isSubmenu } = props;
	const contentRef = useRef<HTMLDivElement>(null);
	const [opening, setOpening] = useState<{ requestKey: string; open: boolean; active: boolean }>();
	const parentOpen = useDropdownMenuOpen();
	useEffect(() => {
		if (isSubmenu && parentOpen === false) setOpening(undefined);
	}, [isSubmenu, parentOpen]);
	const apiUrlCreator = useApiUrlCreator();
	const workspacePath = WorkspaceService.current()?.path ?? "";
	const router = useRouter();
	const local = "fragmentId" in props;
	const fragmentId = local ? props.fragmentId : props.selectionReference.id;
	const request: MaterialUsageRequest = local
		? {
				selectionReference: { kind: "fragment", id: fragmentId, lookedUpIn: apiUrlCreator.catalogName },
				coverage: { type: "catalog", catalogName: apiUrlCreator.catalogName },
				workspacePath,
			}
		: {
				material: props.material,
				selectionReference: props.selectionReference,
				coverage: props.coverage,
				workspacePath,
			};
	const requestKey = JSON.stringify(request);
	const open = opening?.requestKey === requestKey && opening.open;
	const active = opening?.requestKey === requestKey && opening.active && (!isSubmenu || parentOpen !== false);
	const state = useMaterialUsages(active, request);
	const groups = state.groups.filter((group) => group.items.length);
	const allCatalogs = [...groups.map((group) => group.catalog), ...state.failedCatalogs];

	const onSelect = () => {
		props.onSelect?.();
	};

	const onClick = (item: MaterialUsageItem) => {
		onSelect();

		const currentPath = materialUsagePathname(router.path);
		const usagePath = materialUsagePathname(item.article.pathname);
		const target = { ...item.target, workspacePath };
		const sameQuery = getMaterialUsageFromUrl(router.query?.materialUsage) === JSON.stringify(target);
		if (currentPath === usagePath && sameQuery) {
			void highlightMaterialUsage(
				target,
				apiUrlCreator.fromNewArticlePath(item.article.path, item.catalog.name),
				workspacePath,
				usagePath,
			);
		}
	};

	const Menu = isSubmenu ? DropdownMenuSub : DropdownMenu;
	const MenuContent = isSubmenu ? DropdownMenuSubContent : DropdownMenuContent;
	const MenuTrigger = isSubmenu ? DropdownMenuSubTrigger : DropdownMenuTrigger;

	return (
		<Menu
			onOpenChange={(value) =>
				setOpening((previous) => ({
					requestKey,
					open: value,
					active: value || (isSubmenu === true && previous?.requestKey === requestKey && previous.active),
				}))
			}
			open={open}
		>
			<MenuTrigger asChild={!isSubmenu}>{trigger}</MenuTrigger>
			<MenuContent
				aria-busy={state.status === "loading" || state.status === "idle"}
				className="w-80 max-w-[min(calc(100vw-16px),var(--radix-dropdown-menu-content-available-width))] max-h-[var(--radix-dropdown-menu-content-available-height)] !overflow-y-auto overflow-x-hidden text-sm font-normal"
				onFocusOutside={(event) => {
					if (contentRef.current?.matches(":hover")) event.preventDefault();
				}}
				ref={contentRef}
			>
				<UsageStatus kind={request.selectionReference.kind} local={local} state={state} />
				{groups.map((group) => (
					<UsageGroup
						group={group}
						key={group.catalog.name}
						label={catalogLabel(group.catalog, allCatalogs)}
						onSelect={onClick}
						workspacePath={workspacePath}
					/>
				))}
				{state.failedCatalogs.length > 0 && (
					<DropdownMenuGroup aria-label={t("material-usages.unchecked-catalogs")}>
						{groups.length > 0 && <DropdownMenuSeparator />}
						<DropdownMenuLabel className="text-xs font-normal text-muted">
							{t("material-usages.unchecked-catalogs")}
						</DropdownMenuLabel>
						{state.failedCatalogs.map((catalog) => (
							<UncheckedCatalog
								catalog={catalog}
								key={catalog.name}
								label={catalogLabel(catalog, allCatalogs)}
								onSelect={onSelect}
							/>
						))}
					</DropdownMenuGroup>
				)}
			</MenuContent>
		</Menu>
	);
};

export default FragmentUsages;
