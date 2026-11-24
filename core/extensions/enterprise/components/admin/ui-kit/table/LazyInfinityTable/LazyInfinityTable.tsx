import { cn } from "@core-ui/utils/cn";
// biome-ignore lint/style/noRestrictedImports: ignore for now
import styled from "@emotion/styled";
import { columnWidthStyle } from "@ext/enterprise/components/admin/ui-kit/table/columnWidthStyle";
import type { TableComponentProps } from "@ext/enterprise/components/admin/ui-kit/table/TableComponent";
import { TableEmptyRow } from "@ext/enterprise/components/admin/ui-kit/table/TableEmptyRow";
import { TableLoadingRow } from "@ext/enterprise/components/admin/ui-kit/table/TableLoadingRow";
import { useVirtualizer } from "@tanstack/react-virtual";
import { flexRender } from "@ui-kit/DataTable";
import { LegacyScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import {
	type DependencyList,
	type Dispatch,
	memo,
	type SetStateAction,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { renderRow } from "./renderRow";

export type RequestCursor = {
	id: string;
	created_at: string;
};

export type RequestData<T> = {
	data: T[];
	has_more: boolean;
	next_cursor: RequestCursor;
};

interface LazyInfinityTableProps<T> extends TableComponentProps<T> {
	deps: DependencyList;
	hasMore: boolean;
	setData: Dispatch<SetStateAction<T[]>>;
	loadOptions: () => Promise<RequestData<T>>;
	selectedRowIds?: number[];
	selectedRowId?: string | null;
	responsive?: boolean;
	isFetchingProp?: boolean;
	controlledInitialLoad?: boolean;
}

const Wrapper = styled.div`
	position: relative;
	
	> div {
		overflow: unset;
	}

	thead {
		position: sticky;
	}
`;

const Div = styled.div`
	border-color:hsl(var(--secondary-border));
	
	.header-shadow {
		top: 40px !important;
	}
	& > div {
		height:100%;}
`;

const LazyInfinityTableComponent = <T,>(props: LazyInfinityTableProps<T>) => {
	const {
		loadOptions,
		table,
		columns,
		onRowClick,
		hasMore,
		setData,
		deps,
		selectedRowIds = [],
		selectedRowId,
		responsive = true,
		isFetchingProp = false,
		controlledInitialLoad = false,
	} = props;
	const scrollContainerRef = useRef<HTMLDivElement>(null);
	const [isFetching, setIsFetching] = useState(false);
	const isInitialLoadComplete = useRef(false);
	const lastScrollTop = useRef(0);

	const depsRef = useRef(deps);
	const isFetchingRef = useRef(false);

	useEffect(() => {
		const depsChanged = deps.some((dep, i) => !Object.is(dep, depsRef.current[i]));
		if (depsChanged) {
			depsRef.current = deps;
			isInitialLoadComplete.current = false;
			isFetchingRef.current = false;
			setIsFetching(false);
			lastScrollTop.current = 0;
			if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
			if (!controlledInitialLoad) setData([]);
		}
		// biome-ignore lint/correctness/useExhaustiveDependencies: deps is a dynamic array passed as prop
	}, deps);

	// biome-ignore lint/correctness/useExhaustiveDependencies: setData is stable callback from props
	useEffect(() => {
		if (controlledInitialLoad) return;
		if (isInitialLoadComplete.current || isFetchingRef.current) return;

		const loadInitialData = async () => {
			if (isInitialLoadComplete.current || isFetchingRef.current || !hasMore) return;

			isFetchingRef.current = true;
			setIsFetching(true);

			try {
				const newData = await loadOptions();

				if (newData.data.length > 0) {
					setData((prevData) => [...prevData, ...newData.data]);
				}

				if (!newData.has_more) {
					isInitialLoadComplete.current = true;
				}
			} catch (error) {
				console.error("Error loading initial data:", error);
			} finally {
				setIsFetching(false);
				isFetchingRef.current = false;
				// Mark as complete after first load - scroll will trigger more
				isInitialLoadComplete.current = true;
			}
		};

		void loadInitialData();
	}, [loadOptions, hasMore, controlledInitialLoad]);

	const fetchMoreOnBottomReached = useCallback(async () => {
		const canStartFetch = controlledInitialLoad
			? table.getRowModel().rows.length > 0 && !isFetchingProp
			: isInitialLoadComplete.current;
		if (!canStartFetch || isFetchingRef.current) return;

		const scrollContainer = scrollContainerRef.current;
		if (!scrollContainer) return;

		const canLoadMore = hasMore;
		if (!canLoadMore) return;

		const { scrollHeight, scrollTop, clientHeight } = scrollContainer;
		lastScrollTop.current = scrollTop;

		if (scrollTop + clientHeight >= scrollHeight - clientHeight * 0.2) {
			isFetchingRef.current = true;
			setIsFetching(true);

			const scrollHeightBefore = scrollHeight;
			const scrollTopBefore = scrollTop;

			const newData = await loadOptions();
			setData((prevData) => [...prevData, ...newData.data]);

			if (!newData.has_more) {
				setIsFetching(false);
				isFetchingRef.current = false;
				return;
			}

			requestAnimationFrame(() => {
				if (scrollContainer && scrollContainerRef.current) {
					const scrollHeightAfter = scrollContainer.scrollHeight;
					const heightDiff = scrollHeightAfter - scrollHeightBefore;

					if (heightDiff > 0) scrollContainer.scrollTop = scrollTopBefore;
				}
			});

			setIsFetching(false);
			isFetchingRef.current = false;
		}
	}, [loadOptions, setData, hasMore, controlledInitialLoad, isFetchingProp, table]);

	const { rows } = table.getRowModel();

	const rowVirtualizer = useVirtualizer({
		count: rows.length,
		estimateSize: () => 40,
		getScrollElement: () => scrollContainerRef.current,
		overscan: 10,
	});

	return (
		<Div className="relative overflow-hidden flex flex-col max-h-full h-full w-full border rounded-md">
			<LegacyScrollShadowContainer
				className={cn("flex-1 overflow-y-auto max-h-full")}
				onScrollCapture={() => fetchMoreOnBottomReached()}
				ref={scrollContainerRef}
				shadowTopClassName="header-shadow"
			>
				<Wrapper>
					<Table
						className={cn("h-full", responsive && "min-w-full")}
						containerClassName="border-0 rounded-none"
					>
						<colgroup>
							{columns.map((col) => {
								const size = col.size;
								return <col key={col.id} style={size ? { width: `${size}px` } : undefined} />;
							})}
						</colgroup>
						<TableHeader className="bg-secondary-bg top-0">
							{table.getHeaderGroups().map((headerGroup) => (
								<TableRow className="items-center" key={headerGroup.id}>
									{headerGroup.headers.map((header) => {
										const columnSize = columns.find((col) => col.id === header.column.id)?.size;
										return (
											<TableHead
												className={cn(
													"items-center whitespace-nowrap overflow-hidden text-ellipsis",
												)}
												key={header.id}
												style={responsive ? undefined : columnWidthStyle(columnSize)}
											>
												{header.isPlaceholder
													? null
													: flexRender(header.column.columnDef.header, header.getContext())}
											</TableHead>
										);
									})}
								</TableRow>
							))}
						</TableHeader>
						<TableBody className="h-full">
							{table.getRowModel().rows?.length ? (
								<>
									<tr style={{ height: `${rowVirtualizer.getVirtualItems()[0]?.start ?? 0}px` }} />
									{rowVirtualizer.getVirtualItems().map((virtualRow) =>
										renderRow({
											virtualRow,
											rows,
											onRowClick,
											selectedRowIds,
											selectedRowId,
										}),
									)}
									<tr
										style={{
											height: `${
												rowVirtualizer.getTotalSize() -
												(rowVirtualizer.getVirtualItems()[
													rowVirtualizer.getVirtualItems().length - 1
												]?.end ?? 0)
											}px`,
										}}
									/>
									{hasMore && (isFetching || isFetchingProp) && <TableLoadingRow columns={columns} />}
								</>
							) : isFetching || isFetchingProp ? (
								<TableLoadingRow columns={columns} />
							) : (
								<TableEmptyRow columns={columns} />
							)}
						</TableBody>
					</Table>
				</Wrapper>
			</LegacyScrollShadowContainer>
		</Div>
	);
};

export const LazyInfinityTable = memo(LazyInfinityTableComponent) as typeof LazyInfinityTableComponent;
