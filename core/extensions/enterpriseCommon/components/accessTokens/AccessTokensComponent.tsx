import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { GesErrorAlert } from "@ext/enterprise/components/admin/ui-kit/GesErrorAlert";
import { GesErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { getCoreRowModel, getFilteredRowModel, useReactTable } from "@ui-kit/DataTable";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { SectionCounter } from "../../../enterprise/components/admin/ui-kit/Counter";
import { DeleteSelectedConfirm } from "../../../enterprise/components/admin/ui-kit/DeleteSelectedConfirm";
import { TableComponent } from "../../../enterprise/components/admin/ui-kit/table/TableComponent";
import { TableToolbar } from "../../../enterprise/components/admin/ui-kit/table/TableToolbar";
import type { TokenCreatePayload } from "./CreateAccessTokenModal";
import { getGesCloudTokensTableColumns } from "./config/GesCloudTokensTableConfig";
import type { AccessTokenItem } from "./types/AccessTokensComponentTypes";

interface AccessTokensComponentProps {
	getTokens: () => Promise<AccessTokenItem[]>;
	createToken: (payload: TokenCreatePayload) => Promise<string>;
	revokeToken: (id: string) => Promise<void>;
	/** The server the tokens live on, named in the error text. */
	serverUrl: string;
	renderHeader?: (params: { title: ReactNode }) => ReactNode;
	renderEmptyState?: (params: { onCreate: () => void; searchQuery?: string }) => ReactNode;
	/** The table shows and loads, but asks for the tokens only once this is over. */
	pending?: boolean;
}

const AccessTokensComponent = ({
	getTokens,
	createToken,
	revokeToken,
	serverUrl,
	renderHeader,
	renderEmptyState,
	pending = false,
}: AccessTokensComponentProps) => {
	const [tokens, setTokens] = useState<AccessTokenItem[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isLoaded, setIsLoaded] = useState(false);
	const [rowSelection, setRowSelection] = useState({});
	const [loadError, setLoadError] = useState<GesErrorCode | null>(null);
	const [actionError, setActionError] = useState<GesErrorCode | null>(null);

	const loadTokens = useCallback(async () => {
		setIsLoading(true);
		setLoadError(null);
		try {
			setTokens(await getTokens());
		} catch (error) {
			setLoadError(toGesErrorCode(error));
		} finally {
			setIsLoading(false);
			setIsLoaded(true);
		}
	}, [getTokens]);

	useEffect(() => {
		if (!pending) void loadTokens();
	}, [loadTokens, pending]);

	const columns = useMemo(() => getGesCloudTokensTableColumns(), []);

	const table = useReactTable({
		data: tokens,
		columns,
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		onRowSelectionChange: setRowSelection,
		state: {
			rowSelection,
		},
		defaultColumn: { size: 0 },
	});

	const handleFilterChange = useCallback(
		(value: string | null) => {
			table.getColumn("name")?.setFilterValue(value);
		},
		[table],
	);

	const handleCreateToken = useCallback(
		async ({ name, expiresAt }: TokenCreatePayload) => {
			try {
				const token = await createToken({ name, expiresAt });
				setActionError(null);
				const showModalId = ModalToOpenService.addModal(ModalToOpen.ShowAccessToken, {
					token,
					onClose: () => ModalToOpenService.removeModal(showModalId),
				});
				const refreshedTokens = await getTokens();
				setTokens(refreshedTokens);
			} catch (error) {
				setActionError(toGesErrorCode(error));
			}
		},
		[getTokens, createToken],
	);

	const handleCreateClick = useCallback(() => {
		const createModalId = ModalToOpenService.addModal(ModalToOpen.CreateAccessToken, {
			onCreate: handleCreateToken,
			onClose: () => ModalToOpenService.removeModal(createModalId),
		});
	}, [handleCreateToken]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: delete button wont appear without this
	const selectedCount = useMemo(() => table.getFilteredSelectedRowModel().rows.length, [table, rowSelection]);

	const revokeSelected = useCallback(async () => {
		const selectedRows = table.getFilteredSelectedRowModel().rows;
		const selectedIds = selectedRows.map((row) => row.original.id);

		try {
			await Promise.all(selectedIds.map((id) => revokeToken(id)));
			setTokens((prev) => prev.filter((token) => !selectedIds.includes(token.id)));
			setRowSelection({});
			setActionError(null);
		} catch (error) {
			setActionError(toGesErrorCode(error));
		}
	}, [table, revokeToken]);

	const searchQuery = (table.getColumn("name")?.getFilterValue() as string) ?? "";
	const isInitialLoading = isLoading && !isLoaded;
	const isEmpty = !isLoading && !loadError && tokens.length === 0;
	const isEmptySearch = !isLoading && !loadError && Boolean(searchQuery) && table.getRowModel().rows.length === 0;
	const emptyState =
		renderEmptyState && (isEmpty || isEmptySearch)
			? renderEmptyState({ onCreate: handleCreateClick, searchQuery: isEmpty ? undefined : searchQuery })
			: undefined;

	const title = (
		<>
			{t("enterprise-cloud.org-settings.pages.access-tokens")}
			{!isInitialLoading && !loadError && !(isEmpty && renderEmptyState) && (
				<SectionCounter>{tokens.length}</SectionCounter>
			)}
		</>
	);

	return (
		<>
			{renderHeader?.({ title })}
			<div className={renderEmptyState ? "flex flex-1 flex-col" : "h-full"}>
				<GesErrorAlert code={actionError} serverUrl={serverUrl} />
				{loadError && <GesErrorBlock code={loadError} onRetry={loadTokens} serverUrl={serverUrl} />}
				{!loadError &&
					(isEmpty && renderEmptyState ? (
						emptyState
					) : (
						<div className={renderEmptyState ? "flex flex-1 flex-col" : undefined}>
							<TableToolbar
								input={
									<TableToolbarTextInput
										onChange={(event) => handleFilterChange(event.target.value)}
										placeholder={t("enterprise-cloud.org-settings.tokens.placeholder")}
										value={searchQuery}
									/>
								}
							>
								<DeleteSelectedConfirm onConfirm={revokeSelected} selectedCount={selectedCount} />

								<Button
									className="ml-auto"
									onClick={handleCreateClick}
									startIcon="plus"
									variant="outline"
								>
									{t("enterprise-cloud.org-settings.tokens.create")}
								</Button>
							</TableToolbar>

							<TableComponent<AccessTokenItem>
								columns={columns}
								emptyState={emptyState}
								isLoading={isLoading}
								table={table}
							/>
						</div>
					))}
			</div>
		</>
	);
};

export default AccessTokensComponent;
