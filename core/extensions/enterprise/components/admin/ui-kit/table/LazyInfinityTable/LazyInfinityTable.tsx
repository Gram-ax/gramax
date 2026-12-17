import { TableComponent, type TableComponentProps } from "@ext/enterprise/components/admin/ui-kit/table/TableComponent";
import { logError } from "@ext/loggers/opentelemetry";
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

export type RequestCursor = {
	id: string;
	created_at: string;
};

export type RequestData<T> = {
	data: T[];
	has_more: boolean;
	next_cursor: RequestCursor;
};

interface LazyInfinityTableProps<T> extends Omit<TableComponentProps<T>, "onRowClick" | "onWholeRowClick"> {
	deps: DependencyList;
	hasMore: boolean;
	setData: Dispatch<SetStateAction<T[]>>;
	loadOptions: () => Promise<RequestData<T>>;
	onRowClick?: TableComponentProps<T>["onWholeRowClick"];
	isFetchingProp?: boolean;
	controlledInitialLoad?: boolean;
}

const LazyInfinityTableComponent = <T,>(props: LazyInfinityTableProps<T>) => {
	const {
		loadOptions,
		table,
		columns,
		onRowClick,
		hasMore,
		setData,
		deps,
		selectedRowId,
		fixedColumns,
		fillHeight,
		isFetchingProp = false,
		controlledInitialLoad = false,
		emptyState,
		isLoading = false,
	} = props;
	const [isFetching, setIsFetching] = useState(false);
	const isInitialLoadComplete = useRef(false);
	const isExhausted = useRef(false);

	const depsRef = useRef(deps);
	const isFetchingRef = useRef(false);

	useEffect(() => {
		const depsChanged = deps.some((dep, i) => !Object.is(dep, depsRef.current[i]));
		if (depsChanged) {
			depsRef.current = deps;
			isInitialLoadComplete.current = false;
			isExhausted.current = false;
			isFetchingRef.current = false;
			setIsFetching(false);
			if (!controlledInitialLoad) setData([]);
		}
		// biome-ignore lint/correctness/useExhaustiveDependencies: deps is a dynamic array passed as prop
	}, deps);

	// biome-ignore lint/correctness/useExhaustiveDependencies: setData is stable callback from props
	useEffect(() => {
		if (controlledInitialLoad || isLoading) return;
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

				isExhausted.current = !newData.has_more;
			} catch (error) {
				logError("admin-table-load-failed", error);
			} finally {
				setIsFetching(false);
				isFetchingRef.current = false;
				// Mark as complete after first load - scroll will trigger more
				isInitialLoadComplete.current = true;
			}
		};

		void loadInitialData();
	}, [loadOptions, hasMore, controlledInitialLoad, isLoading]);

	const fetchMore = useCallback(async () => {
		const canStartFetch = controlledInitialLoad
			? table.getRowModel().rows.length > 0 && !isFetchingProp
			: isInitialLoadComplete.current;
		if (!canStartFetch || isFetchingRef.current || isExhausted.current) return;

		isFetchingRef.current = true;
		setIsFetching(true);

		const newData = await loadOptions();
		setData((prevData) => [...prevData, ...newData.data]);
		isExhausted.current = !newData.has_more;

		setIsFetching(false);
		isFetchingRef.current = false;
	}, [loadOptions, setData, controlledInitialLoad, isFetchingProp, table]);

	return (
		<TableComponent
			columns={columns}
			emptyState={emptyState}
			fillHeight={fillHeight}
			fixedColumns={fixedColumns}
			isLoading={isLoading}
			isLoadingMore={isFetching || isFetchingProp}
			onBottomReached={hasMore ? fetchMore : undefined}
			onWholeRowClick={onRowClick}
			selectedRowId={selectedRowId}
			table={table}
		/>
	);
};

export const LazyInfinityTable = memo(LazyInfinityTableComponent) as typeof LazyInfinityTableComponent;
