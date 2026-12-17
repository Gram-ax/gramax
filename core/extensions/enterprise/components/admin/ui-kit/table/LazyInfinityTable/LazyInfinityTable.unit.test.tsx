import { act, render, screen } from "@testing-library/react";
import { type ColumnDef, getCoreRowModel, useReactTable } from "@ui-kit/DataTable";
import { useCallback, useState } from "react";
import { LazyInfinityTable, type RequestData } from "./LazyInfinityTable";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

type Item = { id: string };
type Request = { sort: string; resolve: (data: RequestData<Item>) => void };
type Observation = { callback: IntersectionObserverCallback; observer: IntersectionObserver; targets: Set<Element> };

const columns: ColumnDef<Item>[] = [{ accessorKey: "id", header: "Article" }];
const requests: Request[] = [];
const observations: Observation[] = [];
const originalIntersectionObserver = global.IntersectionObserver;

beforeEach(() => {
	requests.length = 0;
	observations.length = 0;
	global.IntersectionObserver = jest.fn((callback: IntersectionObserverCallback) => {
		const targets = new Set<Element>();
		const observer = {
			observe: (target: Element) => targets.add(target),
			unobserve: (target: Element) => targets.delete(target),
			disconnect: () => targets.clear(),
		};
		observations.push({ callback, observer: observer as unknown as IntersectionObserver, targets });
		return observer;
	}) as unknown as typeof IntersectionObserver;
});

afterEach(() => {
	global.IntersectionObserver = originalIntersectionObserver;
});

const Harness = ({
	sort,
	preloaded = false,
	isLoading,
}: {
	sort: string;
	preloaded?: boolean;
	isLoading?: boolean;
}) => {
	const [data, setData] = useState<Item[]>(preloaded ? [{ id: "preloaded" }] : []);
	const [hasMore, setHasMore] = useState(true);
	const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });
	const loadOptions = useCallback(
		() =>
			new Promise<RequestData<Item>>((resolve) => {
				requests.push({
					sort,
					resolve: (page) => {
						setHasMore(page.has_more);
						resolve(page);
					},
				});
			}),
		[sort],
	);
	return (
		<LazyInfinityTable
			columns={columns}
			deps={[sort]}
			hasMore={hasMore}
			isLoading={isLoading}
			loadOptions={loadOptions}
			setData={setData}
			table={table}
		/>
	);
};

const completePage = async (request: Request, id: string, hasMore = true) => {
	await act(async () => request.resolve({ data: [{ id }], has_more: hasMore, next_cursor: null }));
};

const reachBottom = () => {
	const connected = observations.flatMap((observation) =>
		Array.from(observation.targets)
			.filter((target) => target.isConnected)
			.map((target) => ({ observation, target })),
	);
	expect(connected).toHaveLength(1);
	const { observation, target } = connected[0];
	act(() =>
		observation.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], observation.observer),
	);
};

test("loads another page after the initial loader is replaced by rows", async () => {
	render(<Harness sort="views" />);
	expect(requests).toHaveLength(1);
	await completePage(requests[0], "first page");
	expect(screen.getByRole("cell", { name: "first page" })).toBeTruthy();
	reachBottom();
	expect(requests).toHaveLength(2);
	await completePage(requests[1], "second page", false);
	expect(screen.getByRole("cell", { name: "second page" })).toBeTruthy();
	expect(observations.every(({ targets }) => targets.size === 0)).toBe(true);
});

test("continues pagination after sorting clears and reloads the table", async () => {
	const view = render(<Harness preloaded sort="views" />);
	await completePage(requests[0], "original page");
	view.rerender(<Harness preloaded sort="visitors" />);
	expect(requests).toHaveLength(2);
	expect(screen.queryByRole("cell", { name: "original page" })).toBeNull();
	await completePage(requests[1], "sorted first page");
	reachBottom();
	expect(requests).toHaveLength(3);
	expect(requests[2].sort).toBe("visitors");
	await completePage(requests[2], "sorted second page", false);
	expect(screen.getByRole("cell", { name: "sorted second page" })).toBeTruthy();
});

test("disconnects pagination while fetching and on unmount", async () => {
	const view = render(<Harness sort="views" />);
	await completePage(requests[0], "first page");
	reachBottom();
	expect(observations.every(({ targets }) => targets.size === 0)).toBe(true);
	await completePage(requests[1], "second page");
	view.unmount();
	expect(observations.every(({ targets }) => targets.size === 0)).toBe(true);
});

test("while its page is loading, shows the header with the loading row and asks for nothing until it ends", async () => {
	const view = render(<Harness isLoading preloaded sort="views" />);
	expect(screen.getByRole("columnheader", { name: "Article" })).toBeTruthy();
	expect(screen.getByText("loading")).toBeTruthy();
	expect(screen.queryByRole("cell", { name: "preloaded" })).toBeNull();
	expect(requests).toHaveLength(0);

	view.rerender(<Harness isLoading={false} preloaded sort="views" />);
	expect(requests).toHaveLength(1);
	await completePage(requests[0], "first page");
	expect(screen.getByRole("cell", { name: "first page" })).toBeTruthy();
});
