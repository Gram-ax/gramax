import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { DeleteSelectedButton } from "@ext/enterprise/components/admin/ui-kit/DeleteSelectedButton";
import { TableCellComponent } from "@ext/enterprise/components/admin/ui-kit/table/TableCellComponent";
import { TableHeaderComponent } from "@ext/enterprise/components/admin/ui-kit/table/TableHeaderComponent";
import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import { useRowSelection } from "@ext/enterprise/components/admin/ui-kit/table/useRowSelection";
import { useSelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/useSelectableTable";
import { NotificationChannelSelect } from "@ext/enterprise/notifications/subscriptions/NotificationChannelSelect";
import type {
	NotificationChannel,
	PersonalSubscriptionChannels,
	SubscriptionChannelChange,
} from "@ext/enterprise/notifications/subscriptions/types";
import { databaseNotConfigured } from "@ext/enterprise/notifications/subscriptions/types";
import { useNotificationLoading } from "@ext/enterprise/notifications/useNotificationLoading";
import t, { pluralFormOf } from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Alert, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import type { ColumnDef } from "@ui-kit/DataTable";
import { Icon } from "@ui-kit/Icon";
import { IconTooltip } from "@ui-kit/IconTooltip";
import { OffsetScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { SectionHeader } from "@ui-kit/SettingsWindow";
import { Skeleton } from "@ui-kit/Skeleton";
import { Table, TableBody, TableRow } from "@ui-kit/Table";
import { Toast } from "@ui-kit/Toast";
import { OverflowTooltip } from "@ui-kit/Tooltip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const ESTIMATED_ROW_HEIGHT = 64;
const ALL_CATALOGS = "__all__";

type Row = PersonalSubscriptionChannels["subscriptions"][number];
type SubscriptionTab = "personal" | "group";

const getRowId = (row: Row) => row.id;
const canSelectRow = (row: Row) => row.canEdit;

const NotificationChannelsSkeleton = () => (
	<div aria-hidden className="flex flex-col gap-4" data-skeleton="notification-channels">
		<div className="flex items-center justify-between gap-4 border-b border-secondary-border pb-4">
			<div className="flex flex-1 flex-col gap-1.5">
				<Skeleton className="h-4 w-40" />
				<Skeleton className="h-3 w-72 max-w-full" />
			</div>
			<Skeleton className="h-9 w-56 shrink-0 rounded-lg" />
		</div>
		<div className="flex items-center gap-2">
			<Skeleton className="h-9 w-60 rounded-lg" />
			<Skeleton className="h-9 w-48 rounded-lg" />
			<Skeleton className="h-9 w-40 rounded-lg" />
		</div>
		<div className="overflow-hidden rounded-lg border border-secondary-border">
			{[0, 1, 2, 3, 4].map((index) => (
				<div
					className="flex items-center gap-3 border-b border-secondary-border px-3 py-3 last:border-b-0"
					key={index}
				>
					<Skeleton className="size-4 shrink-0 rounded" />
					<div className="flex flex-1 flex-col gap-1.5">
						<Skeleton className="h-4 w-2/5" />
						<Skeleton className="h-3 w-3/5" />
					</div>
				</div>
			))}
		</div>
	</div>
);

export default function NotificationChannelsSection() {
	const api = useApiUrlCreator();
	const [data, setData] = useState<PersonalSubscriptionChannels | null>(null);
	const [failed, setFailed] = useState<boolean | typeof databaseNotConfigured>(false);
	const [pendingSaves, setPendingSaves] = useState(0);
	const saving = pendingSaves > 0;
	const [pendingRemovalIds, setPendingRemovalIds] = useState<Set<string>>(() => new Set());
	const unsubscribing = pendingRemovalIds.size > 0;
	const rowOrder = useRef(new Map<string, number>());
	const [tab, setTab] = useState<SubscriptionTab>("personal");
	const [query, setQuery] = useState("");
	const [selectedCatalog, setSelectedCatalog] = useState(ALL_CATALOGS);
	const scrollRef = useRef<HTMLDivElement>(null);
	const [removed, setRemoved] = useState<Row[][]>([]);
	const restoring = useRef(new Set<Row[]>());
	const mutationSeq = useRef(0);
	const { rowSelection, setRowSelection, selectedIdsSet } = useRowSelection();
	const [retry, setRetry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry reloads the same settings.
	useEffect(() => {
		let active = true;
		setData(null);
		setFailed(false);
		setRemoved([]);
		setRowSelection({});
		async function load() {
			try {
				const response = await FetchService.fetch<
					PersonalSubscriptionChannels | { reason: typeof databaseNotConfigured }
				>(api.personalNotificationChannels(), undefined, MimeTypes.text, Method.POST, false);
				const result = response.ok && (await response.json());
				if (active && result) {
					if ("reason" in result) return setFailed(result.reason);
					rowOrder.current = new Map(result.subscriptions.map((row, index) => [row.id, index]));
					const hasPersonal = result.subscriptions.some((row) => !row.group);
					const hasGroup = result.subscriptions.some((row) => Boolean(row.group));
					setTab(!hasPersonal && hasGroup ? "group" : "personal");
					setData(result);
				} else if (active) setFailed(true);
			} catch {
				if (active) setFailed(true);
			}
		}
		void load();
		return () => {
			active = false;
		};
	}, [api, retry]);
	const postChange = useCallback(
		async (change: SubscriptionChannelChange): Promise<boolean> => {
			try {
				const response = await FetchService.fetch<boolean>(
					api.personalNotificationChannels(true),
					JSON.stringify(change),
					MimeTypes.json,
					Method.POST,
					false,
				);
				return response.ok && (await response.json()) === true;
			} catch {
				return false;
			}
		},
		[api],
	);
	const saveUnsubscribe = useCallback(
		async (ids: string[]): Promise<boolean> => {
			if (!ids.length) return false;
			setPendingSaves((n) => n + 1);
			setFailed(false);
			try {
				for (let start = 0; start < ids.length; start += 500) {
					const chunk = ids.slice(start, start + 500);
					const payload: SubscriptionChannelChange =
						chunk.length === 1 ? { id: chunk[0], subscribed: false } : { ids: chunk, subscribed: false };
					const ok = await postChange(payload);
					if (!ok) {
						setFailed(true);
						return false;
					}
				}
				return true;
			} finally {
				setPendingSaves((n) => n - 1);
			}
		},
		[postChange],
	);
	const saveRestore = useCallback(
		async (batch: Row[]): Promise<boolean> => {
			if (!batch.length) return false;
			setPendingSaves((n) => n + 1);
			setFailed(false);
			try {
				const items = batch.map(({ resourceId, path, title, nodeKind, includeComments }) => ({
					resourceId,
					path,
					title,
					nodeKind,
					...(includeComments && { includeComments }),
				}));
				for (let start = 0; start < items.length; start += 500) {
					const ok = await postChange({ restore: items.slice(start, start + 500) });
					if (!ok) {
						setFailed(true);
						return false;
					}
				}
				return true;
			} finally {
				setPendingSaves((n) => n - 1);
			}
		},
		[postChange],
	);
	const changeChannel = useCallback(
		async (channel: NotificationChannel) => {
			mutationSeq.current += 1;
			setPendingSaves((n) => n + 1);
			setFailed(false);
			try {
				const ok = await postChange({ channel });
				if (!ok) {
					setFailed(true);
					return;
				}
				setData(
					(previous) =>
						previous && {
							...previous,
							channel,
							channelOverride: channel,
						},
				);
			} finally {
				setPendingSaves((n) => n - 1);
			}
		},
		[postChange],
	);
	async function unsubscribe(rowsToRemove: Row[]) {
		mutationSeq.current += 1;
		const ids = rowsToRemove.map(({ id }) => id);
		setPendingRemovalIds((prev) => new Set([...prev, ...ids]));
		try {
			const ok = await saveUnsubscribe(ids);
			if (!ok) return;
			const removedSet = new Set(ids);
			setData(
				(prev) =>
					prev && { ...prev, subscriptions: prev.subscriptions.filter(({ id }) => !removedSet.has(id)) },
			);
			setRowSelection((previous) => {
				const remaining = { ...previous };
				for (const id of ids) delete remaining[id];
				return remaining;
			});
			setRemoved((previous) => [...previous, rowsToRemove]);
		} finally {
			setPendingRemovalIds((prev) => {
				const next = new Set(prev);
				for (const id of ids) next.delete(id);
				return next;
			});
		}
	}
	async function restore(batch: Row[]) {
		if (restoring.current.has(batch)) return;
		restoring.current.add(batch);
		const seq = ++mutationSeq.current;
		setPendingSaves((n) => n + 1);
		try {
			const ok = await saveRestore(batch);
			if (!ok) return;
			setRemoved((previous) => previous.filter((item) => item !== batch));
			setData((previous) => {
				if (!previous) return previous;
				const existing = new Set(previous.subscriptions.map(({ id }) => id));
				const restored = batch.filter(({ id }) => !existing.has(id));
				const order = rowOrder.current;
				const subscriptions = [...previous.subscriptions, ...restored].sort(
					(a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
				);
				return { ...previous, subscriptions };
			});
			// Refresh silently so restored rows receive their new server-assigned IDs for subsequent unsubscribes.
			try {
				const response = await FetchService.fetch<
					PersonalSubscriptionChannels | { reason: typeof databaseNotConfigured }
				>(api.personalNotificationChannels(), undefined, MimeTypes.text, Method.POST, false);
				const refreshed = response.ok && (await response.json());
				if (
					mutationSeq.current === seq &&
					refreshed &&
					!("reason" in refreshed) &&
					Array.isArray(refreshed.subscriptions)
				) {
					rowOrder.current = new Map(refreshed.subscriptions.map((row, index) => [row.id, index]));
					setData(refreshed);
				}
			} catch {
				// Keep optimistic restored rows if the background refresh fails.
			}
		} finally {
			restoring.current.delete(batch);
			setPendingSaves((n) => n - 1);
		}
	}
	const personalSubscriptions = useMemo(() => (data?.subscriptions ?? []).filter((row) => !row.group), [data]);
	const groupSubscriptions = useMemo(() => (data?.subscriptions ?? []).filter((row) => Boolean(row.group)), [data]);
	const tabSubscriptions = tab === "personal" ? personalSubscriptions : groupSubscriptions;
	const catalogs = useMemo(() => {
		const map = new Map<string, string>();
		for (const row of tabSubscriptions) {
			if (!map.has(row.resourceId)) map.set(row.resourceId, row.catalogTitle || row.resourceId);
		}
		return [...map.entries()].map(([id, title]) => ({ id, title })).sort((a, b) => a.title.localeCompare(b.title));
	}, [tabSubscriptions]);
	const activeCatalog =
		selectedCatalog !== ALL_CATALOGS && catalogs.some((c) => c.id === selectedCatalog)
			? selectedCatalog
			: ALL_CATALOGS;
	const rows = useMemo(() => {
		const byCatalog =
			activeCatalog === ALL_CATALOGS
				? tabSubscriptions
				: tabSubscriptions.filter((row) => row.resourceId === activeCatalog);
		const needle = query.trim().toLocaleLowerCase();
		if (!needle) return byCatalog;
		return byCatalog.filter((row) =>
			[
				row.title,
				row.catalogTitle ?? "",
				...(row.ancestors ?? []),
				row.group ?? "",
				row.resourceId,
				row.path,
			].some((text) => text.toLocaleLowerCase().includes(needle)),
		);
	}, [activeCatalog, query, tabSubscriptions]);
	const mailConfigured = data?.mailConfigured;
	const effectiveChannel: NotificationChannel = mailConfigured ? (data?.channel ?? "app-and-mail") : "app";
	const isPersonalTab = tab === "personal";
	const hasEditableSubscriptions = isPersonalTab && personalSubscriptions.some(canSelectRow);
	const selectedRows = rows.filter((row) => row.canEdit && selectedIdsSet.has(row.id));
	const showCatalogInBreadcrumb = activeCatalog === ALL_CATALOGS;
	const columns = useMemo<ColumnDef<Row>[]>(() => {
		const base: ColumnDef<Row>[] = [
			{
				id: "subscription",
				header: () => t("notifications.subscriptions.target-heading"),
				cell: ({ row: { original: row } }) => {
					const breadcrumb =
						row.nodeKind === "catalog"
							? t("notifications.subscriptions.entire-catalog")
							: [
									...(showCatalogInBreadcrumb && row.catalogTitle ? [row.catalogTitle] : []),
									...(row.ancestors ?? []),
								].join(" › ");
					return (
						<div className="flex min-w-0 flex-col gap-0.5">
							<OverflowTooltip
								className="block min-w-0 overflow-hidden whitespace-nowrap text-sm font-medium [text-overflow:ellipsis]"
								tabIndex={0}
							>
								{row.title}
							</OverflowTooltip>
							{breadcrumb && (
								<OverflowTooltip className="block min-w-0 overflow-hidden whitespace-nowrap text-xs text-muted [text-overflow:ellipsis]">
									{breadcrumb}
								</OverflowTooltip>
							)}
						</div>
					);
				},
			},
		];
		if (!isPersonalTab) {
			base.push({
				id: "group",
				header: () => t("notifications.subscriptions.group-heading"),
				cell: ({ row: { original: row } }) => (
					<div className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
						<Icon aria-hidden className="size-3.5 shrink-0" icon="users" />
						<OverflowTooltip className="block min-w-0 overflow-hidden whitespace-nowrap [text-overflow:ellipsis]">
							{row.group}
						</OverflowTooltip>
					</div>
				),
			});
		}
		return base;
	}, [isPersonalTab, showCatalogInBreadcrumb]);
	const { table, allColumns } = useSelectableTable({
		columns,
		data: rows,
		enableRowSelection: canSelectRow,
		getRowId,
		onRowSelectionChange: setRowSelection,
		rowSelection,
		selectable: hasEditableSubscriptions,
		sortable: false,
	});
	const tableRows = table.getRowModel().rows;
	const virtualizer = useVirtualizer({
		count: tableRows.length,
		getItemKey: (index) => tableRows[index].id,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => ESTIMATED_ROW_HEIGHT,
		overscan: 8,
		useAnimationFrameWithResizeObserver: true,
	});
	const visibleRows = virtualizer.getVirtualItems();
	const first = visibleRows[0];
	const last = visibleRows[visibleRows.length - 1];
	const bottomSpace = last ? virtualizer.getTotalSize() - last.end : 0;
	const hasSubscriptions = Boolean(data?.subscriptions.length);
	const hasTabSubscriptions = tabSubscriptions.length > 0;
	const { showSkeleton, pending } = useNotificationLoading(!failed && !data);
	return (
		<div className="flex h-full min-h-0 flex-col gap-4 px-5 pb-4 pt-3">
			<SectionHeader
				description={t("notifications.subscriptions.personal-description")}
				title={t("notifications.title")}
			/>

			{pending ? (
				<div aria-busy aria-label={t("notifications.loading")} className="flex flex-1 flex-col" role="status">
					{showSkeleton && <NotificationChannelsSkeleton />}
				</div>
			) : (
				<>
					{data && (
						<div className="flex flex-wrap items-center justify-between gap-4 border-b border-secondary-border pb-4">
							<div className="flex min-w-0 flex-1 flex-col gap-0.5">
								<div className="flex items-center gap-1.5">
									<label
										className="text-sm font-medium text-primary-fg"
										htmlFor="notification-channel"
									>
										{t("notifications.subscriptions.channel")}
									</label>
									{!mailConfigured && (
										<IconTooltip
											aria-label={t("notifications.subscriptions.channel-unavailable-label")}
											className="inline-flex shrink-0"
											content={t("notifications.subscriptions.channel-unavailable")}
											icon="circle-alert"
											iconClassName="text-status-error"
											showOnTouch
										/>
									)}
								</div>
								<p className="text-xs text-muted" id="notification-channel-description">
									{t("notifications.subscriptions.channel-description")}
								</p>
							</div>
							<div className="w-56 shrink-0">
								<NotificationChannelSelect
									descriptionId="notification-channel-description"
									disabled={!mailConfigured || saving}
									id="notification-channel"
									label={t("notifications.subscriptions.channel")}
									onChange={(value) => void changeChannel(value)}
									value={effectiveChannel}
								/>
							</div>
						</div>
					)}

					{hasSubscriptions && (
						<div className="flex flex-col gap-0.5">
							<h3 className="text-sm font-medium text-primary-fg">
								{t("notifications.subscriptions.personal-list")}
							</h3>
							<p className="text-xs text-muted">
								{t("notifications.subscriptions.personal-list-description")}
							</p>
						</div>
					)}

					{hasSubscriptions && (
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
								{hasTabSubscriptions && (
									<TableToolbarTextInput
										aria-label={t("notifications.subscriptions.personal-search")}
										onChange={(event) => {
											setQuery(event.target.value);
											setRowSelection({});
											if (scrollRef.current) scrollRef.current.scrollTop = 0;
										}}
										placeholder={t("notifications.subscriptions.personal-search")}
										value={query}
									/>
								)}
								{hasTabSubscriptions && catalogs.length > 1 && (
									<div className="w-52 shrink-0">
										<Select
											onValueChange={(value) => {
												setSelectedCatalog(value);
												setRowSelection({});
												if (scrollRef.current) scrollRef.current.scrollTop = 0;
											}}
											value={activeCatalog}
										>
											<SelectTrigger
												aria-label={t("notifications.subscriptions.catalog-filter")}
												className="w-full"
											>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value={ALL_CATALOGS}>
													{t("notifications.subscriptions.all-catalogs")}
												</SelectItem>
												{catalogs.map((catalog) => (
													<SelectItem key={catalog.id} value={catalog.id}>
														{catalog.title}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
								)}
								{groupSubscriptions.length > 0 && (
									<div className="w-44 shrink-0">
										<Select
											onValueChange={(value) => {
												setTab(value as SubscriptionTab);
												setRowSelection({});
												if (scrollRef.current) scrollRef.current.scrollTop = 0;
											}}
											value={tab}
										>
											<SelectTrigger
												aria-label={t("notifications.subscriptions.scope-filter")}
												className="w-full"
											>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="personal">
													{t("notifications.subscriptions.personal-tab")}
												</SelectItem>
												<SelectItem value="group">
													{t("notifications.subscriptions.group-tab")}
												</SelectItem>
											</SelectContent>
										</Select>
									</div>
								)}
							</div>
							{isPersonalTab && hasTabSubscriptions && (
								<DeleteSelectedButton
									count={selectedRows.length}
									disabled={saving}
									icon="bell-off"
									label={t("notifications.subscriptions.unsubscribe")}
									loading={unsubscribing}
									onClick={() => void unsubscribe(selectedRows)}
								/>
							)}
						</div>
					)}
					{failed &&
						(data ? (
							<Alert focus="low" role="alert" status="error">
								<AlertIcon icon="circle-alert" />
								<AlertDescription>{t("notifications.subscriptions.personal-error")}</AlertDescription>
							</Alert>
						) : (
							<SettingsEmptyState
								action={
									failed === databaseNotConfigured
										? undefined
										: {
												label: t("settings-empty.retry"),
												icon: "rotate-ccw",
												onClick: () => setRetry((value) => value + 1),
											}
								}
								className="h-auto min-h-fit py-4"
								description={t(
									failed === databaseNotConfigured
										? "notifications.subscriptions.database-description"
										: "notifications.subscriptions.personal-load-description",
								)}
								icon="circle-alert"
								opticalCenter={false}
								title={t(
									failed === databaseNotConfigured
										? "notifications.subscriptions.database-title"
										: "notifications.subscriptions.personal-load-error",
								)}
							/>
						))}
					{data && !rows.length && (
						<div className="flex flex-1" role="status">
							<SettingsEmptyState
								description={
									hasTabSubscriptions
										? t("notifications.subscriptions.no-matches-description")
										: hasSubscriptions
											? undefined
											: t("notifications.subscriptions.personal-empty-description")
								}
								icon={hasTabSubscriptions ? "search-x" : "bell"}
								title={t(
									hasTabSubscriptions
										? "notifications.subscriptions.no-matches"
										: hasSubscriptions
											? isPersonalTab
												? "notifications.subscriptions.personal-tab-empty"
												: "notifications.subscriptions.group-tab-empty"
											: "notifications.subscriptions.personal-empty",
								)}
							/>
						</div>
					)}
					{!!rows.length && (
						<div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border">
							<OffsetScrollShadowContainer
								className="min-h-0 [&>div>div]:overflow-visible"
								ref={scrollRef}
								topOffset={41}
							>
								<Table
									aria-label={t("notifications.subscriptions.personal-list")}
									className="table-fixed text-sm min-w-[32rem]"
									containerClassName="border-0 rounded-none"
								>
									<colgroup>
										{hasEditableSubscriptions && <col className="w-8" />}
										{isPersonalTab ? (
											<col className="w-full" />
										) : (
											<>
												<col className="w-[62%]" />
												<col className="w-[38%]" />
											</>
										)}
									</colgroup>
									<TableHeaderComponent
										className="sticky top-0 [box-shadow:0_1px_0_0_hsl(var(--border))] [&_tr]:border-0"
										table={table}
									/>
									<TableBody>
										{first?.start > 0 && (
											<tr aria-hidden>
												<td
													className="p-0"
													colSpan={allColumns.length}
													style={{ height: first.start }}
												/>
											</tr>
										)}
										{visibleRows.map((item) => {
											const row = tableRows[item.index];
											const removing = pendingRemovalIds.has(row.id);
											return (
												<TableRow
													className={
														removing
															? "pointer-events-none opacity-50 [&>*]:border-b [&>*]:border-secondary-border"
															: "[&>*]:border-b [&>*]:border-secondary-border"
													}
													data-index={item.index}
													data-state={row.getIsSelected() ? "selected" : undefined}
													key={row.id}
													ref={virtualizer.measureElement}
												>
													{row.getVisibleCells().map((cell) => (
														<TableCellComponent cell={cell} key={cell.id} />
													))}
												</TableRow>
											);
										})}
										{bottomSpace > 0 && (
											<tr aria-hidden>
												<td
													className="p-0"
													colSpan={allColumns.length}
													style={{ height: bottomSpace }}
												/>
											</tr>
										)}
									</TableBody>
								</Table>
							</OffsetScrollShadowContainer>
						</div>
					)}
					{!!removed.length && (
						<div className="sticky bottom-2 ml-auto flex max-w-full flex-col gap-2" role="status">
							{removed.map((batch) => {
								const close = () => setRemoved((previous) => previous.filter((item) => item !== batch));
								return (
									<Toast
										closeAction
										key={batch[0].id}
										onClose={close}
										primaryAction={
											<Button
												onClick={() => void restore(batch)}
												size="xs"
												type="button"
												variant="ghost"
											>
												{t("notifications.subscriptions.undo-removal")}
											</Button>
										}
										title={
											batch.length === 1
												? t("notifications.subscriptions.removed", { title: batch[0].title })
												: t(
														`notifications.subscriptions.removed-many.${pluralFormOf(batch.length)}`,
														{
															count: batch.length,
														},
													)
										}
									/>
								);
							})}
						</div>
					)}
				</>
			)}
		</div>
	);
}
