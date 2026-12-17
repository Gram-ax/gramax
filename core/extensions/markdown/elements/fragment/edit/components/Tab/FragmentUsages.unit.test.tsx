import type Link from "@components/Atoms/Link";
import type { NDJsonReadStream } from "@core/utils/readNDJson";
import UiLanguage, { ContentLanguage } from "@ext/localization/core/model/Language";
import type { MaterialUsageDiagnostic, MaterialUsageEvent, MaterialUsageItem } from "@ext/serach/Searcher";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type ComponentProps, useState } from "react";
import FragmentUsages from "./FragmentUsages";
import type { MaterialUsagesState } from "./useMaterialUsages";

let mockState: MaterialUsagesState;
let mockLanguage = UiLanguage.ru;
let mockWorkspace = "/workspace";
let mockArticlePath: string;
let mockRouterPath = "/current";
let mockRouterBasePath = "";
let mockRouterQuery: Record<string, string> = {};
let mockLiveRequests = false;
const mockApi = {
	catalogName: "docs",
	get articlePath() {
		return mockArticlePath;
	},
	getMaterialUsages: () => "/material-usages",
	fromNewArticlePath: (articlePath: string, catalogName: string) => ({ articlePath, catalogName }),
};
const mockFetch = jest.fn();
const mockNavigate = jest.fn();
const mockHighlight = jest.fn();
const mockUsages = jest.fn();

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ path: mockRouterPath, basePath: mockRouterBasePath, query: mockRouterQuery }),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => (mockWorkspace ? { path: mockWorkspace } : undefined) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("./useMaterialUsages", () => ({
	useMaterialUsages: (open: boolean, request: unknown) => {
		mockUsages(open, request);
		if (mockLiveRequests) return jest.requireActual("./useMaterialUsages").useMaterialUsages(open, request);
		return mockState;
	},
}));
jest.mock("@ext/materialUsages/logic/highlightMaterialUsage", () => ({
	getMaterialUsageFromUrl: (fallbackQuery?: string) =>
		jest.requireActual("@ext/materialUsages/logic/highlightMaterialUsage").getMaterialUsageFromUrl(fallbackQuery),
	highlightMaterialUsage: (...args: unknown[]) => mockHighlight(...args),
	materialUsagePathname: (path: string, basePath = "") => {
		const strip = (value: string) => (value.length > 1 ? value.replace(/\/+$/, "") : value);
		const resolved = strip(new URL(path.startsWith("/") ? path : `/${path}`, "https://app.test").pathname);
		const normalizedBase = basePath
			? strip(new URL(basePath.startsWith("/") ? basePath : `/${basePath}`, "https://app.test").pathname)
			: "";
		if (
			normalizedBase &&
			normalizedBase !== "/" &&
			(resolved === normalizedBase || resolved.startsWith(`${normalizedBase}/`))
		)
			return strip(resolved.slice(normalizedBase.length) || "/");
		return resolved;
	},
}));
jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	return {
		...actual,
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (key: string, values?: Record<string, string | number>) => actual.default(key, values, mockLanguage),
	};
});
jest.mock("@components/Atoms/Link", () => {
	const React: typeof import("react") = jest.requireActual("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: React.forwardRef<HTMLAnchorElement, ComponentProps<typeof Link>>(
			({ href, onClick, children, ...props }, ref) => (
				<a
					{...props}
					href={href.pathname}
					onClick={(event) => {
						onClick?.(event);
						event.preventDefault();
						mockNavigate(href);
					}}
					ref={ref}
				>
					{children}
				</a>
			),
		),
	};
});

const material = { kind: "fragment" as const, owner: "tools", path: "tools/fragments/shared.md" };
const item = (
	name: string,
	path: string,
	language: MaterialUsageItem["article"]["language"] = ContentLanguage.ru,
	title = "Статья",
): MaterialUsageItem => ({
	catalog: { name, title: "Каталог" },
	article: { path: `${name}/${path}`, pathname: `/${name}/${language}/${path}`, language, title },
	target: {
		material,
		selectionReference: { kind: "fragment", id: "shared", lookedUpIn: "docs", scope: "workspace" },
		consumer: { catalogName: name, articlePath: `${name}/${path}`, language },
		chain: [],
	},
});
const groups = (...items: MaterialUsageItem[]): MaterialUsagesState["groups"] =>
	[...new Set(items.map((row) => row.catalog.name))].map((name) => ({
		type: "catalog",
		catalog: items.find((row) => row.catalog.name === name).catalog,
		items: items.filter((row) => row.catalog.name === name),
	}));

type Surface = "fragment" | "template" | "local";
const Scene = ({
	surface = "fragment",
	id = "shared",
	onSelect,
}: {
	surface?: Surface;
	id?: string;
	onSelect?: () => void;
}) => (
	<ComponentVariantProvider variant="glass">
		<TooltipProvider>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<button type="button">Действия</button>
				</DropdownMenuTrigger>
				<DropdownMenuContent>
					<FragmentUsages
						{...(surface === "local"
							? { fragmentId: id }
							: {
									material: { ...material, kind: surface },
									selectionReference: { kind: surface, id, lookedUpIn: "docs", scope: "workspace" },
									coverage: { type: "workspace" as const },
								})}
						isSubmenu
						onSelect={onSelect}
						trigger={<>Посмотреть использования</>}
					/>
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>
	</ComponentVariantProvider>
);

const openMenu = async () => {
	const actions = screen.getByRole("button", { name: "Действия" });
	actions.focus();
	fireEvent.keyDown(actions, { key: "Enter" });
	fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Посмотреть использования" }), { key: "ArrowRight" });
	return screen.findByTestId("sub-content");
};
const reset = () => {
	jest.clearAllMocks();
	mockState = { status: "loading", groups: [], failedCatalogs: [] };
	mockLanguage = UiLanguage.ru;
	mockWorkspace = "/workspace";
	mockArticlePath = undefined;
	mockRouterPath = "/current";
	mockRouterBasePath = "";
	mockRouterQuery = {};
	mockLiveRequests = false;
	mockFetch.mockReset();
};

describe.each<Surface>(["fragment", "template", "local"])("%s usage surface", (surface) => {
	beforeEach(reset);

	test.each(["empty", "loading", "error", "populated", "partial", "overflow", "zero-one-many", "long-text"])(
		"renders %s through the shared menu",
		async (scenario) => {
			const long = "ОченьДлинныйЗаголовок".repeat(30);
			if (scenario === "empty") mockState.status = "complete";
			if (scenario === "populated") mockState.status = "complete";
			if (scenario === "partial" || scenario === "error") mockState.status = "partial";
			if (scenario !== "empty" && scenario !== "zero-one-many")
				mockState.groups = groups(item("docs", "a.md"), item("other", "b.md", ContentLanguage.en));
			if (scenario === "partial")
				mockState.failedCatalogs = [{ name: "cold", title: "Недоступный", pathname: "/cold" }];
			if (scenario === "overflow")
				mockState.groups = groups(...Array.from({ length: 80 }, (_, i) => item("docs", `${i}.md`)));
			if (scenario === "long-text") {
				const first = item("docs", `${long}.md`, ContentLanguage.ru, long);
				first.catalog.title = long;
				mockState.groups = groups(
					first,
					item("docs", "second.md", ContentLanguage.en, long),
					item("other", "untitled.md", "none", ""),
				);
			}
			const view = render(<Scene surface={surface} />);
			const menu = await openMenu();
			const status = within(menu).queryByRole("status");
			if (scenario !== "populated") expect(status.getAttribute("aria-live")).toBe("polite");
			expect(menu.className).toContain("w-80");
			expect(menu.className).toContain(
				"max-w-[min(calc(100vw-16px),var(--radix-dropdown-menu-content-available-width))]",
			);
			expect(menu.className).toContain("max-h-[var(--radix-dropdown-menu-content-available-height)]");
			expect(menu.className).toContain("!overflow-y-auto");
			expect(menu.className).toContain("text-sm");
			expect(menu.className).toContain("font-normal");
			if (status) expect(status.className).toContain("[overflow-wrap:anywhere]");
			const emptyText =
				surface === "template"
					? "Шаблон не используется ни в одной из статей"
					: "Фрагмент не используется ни в одной из статей";
			if (scenario === "empty") {
				expect(status.textContent).toContain(emptyText);
				expect(within(menu).queryByRole("group")).toBeNull();
				if (surface === "local") expect(status.textContent).toContain("Проверены статьи текущего каталога.");
			} else if (scenario === "partial" || scenario === "error") {
				expect(status.textContent).toContain("Проверены не все каталоги");
				expect(status.textContent).not.toContain(emptyText);
				expect(within(menu).getAllByRole("menuitem")).toHaveLength(scenario === "partial" ? 3 : 2);
				expect(status.querySelector(".text-status-warning-fg")).toBeTruthy();
				if (scenario === "partial") {
					expect(status.textContent).not.toContain("Недоступный");
					expect(within(menu).getByRole("menuitem", { name: "Недоступный" }).getAttribute("href")).toBe(
						"/cold",
					);
				}
			} else if (scenario === "populated") {
				expect(status).toBeNull();
				expect(within(menu).queryByText("Проверка завершена")).toBeNull();
				expect(
					within(menu)
						.getAllByRole("group")
						.map((group) => group.getAttribute("aria-label")),
				).toEqual(["Каталог (docs)", "Каталог (other)"]);
				expect(within(menu).getByTitle("Русский").querySelector("[aria-hidden]").textContent).toBe("RU");
				expect(within(menu).getByTitle("English").querySelector("[aria-hidden]").textContent).toBe("EN");
			} else {
				expect(status.textContent).toContain("Проверяем использования…");
				expect(menu.getAttribute("aria-busy")).toBe("true");
				expect(status.querySelector("svg").classList.contains("h-4")).toBe(true);
				expect(status.querySelector("svg").classList.contains("w-4")).toBe(true);
				expect(status.firstElementChild.classList.contains("items-center")).toBe(true);
				expect(status.textContent).not.toContain(emptyText);
			}
			if (scenario === "overflow") expect(within(menu).getAllByRole("menuitem")).toHaveLength(80);
			if (scenario === "long-text") {
				expect(within(menu).getAllByRole("menuitem")[0].textContent).toContain(`${long}.md`);
				expect(
					within(menu).getAllByRole("menuitem")[0].querySelectorAll("[data-state]").length,
				).toBeGreaterThan(0);
				expect(within(menu).getByText("untitled.md")).toBeTruthy();
				expect(within(menu).getByTitle("Русский").className).toContain("shrink-0");
			}
			if (scenario === "zero-one-many") {
				for (const count of [1, 3]) {
					mockState = {
						...mockState,
						groups: groups(...Array.from({ length: count }, (_, i) => item(`catalog-${i}`, `${i}.md`))),
					};
					view.rerender(<Scene surface={surface} />);
					expect(within(menu).getAllByRole("group")).toHaveLength(count);
					expect(within(menu).getAllByRole("menuitem")).toHaveLength(count);
				}
				mockState = { status: "partial", groups: [], failedCatalogs: [] };
				view.rerender(<Scene surface={surface} />);
				expect(status.textContent).toContain("Проверены не все каталоги");
				expect(status.textContent).not.toContain(emptyText);
			}
			if (mockState.status !== "loading") {
				expect(menu.getAttribute("aria-busy")).toBe("false");
				expect(status?.querySelector("svg.animate-spin") ?? null).toBeNull();
			}
		},
	);
});

describe("progressive usage interactions", () => {
	beforeEach(reset);

	test.each(["pointer", "Enter", " "])(
		"closes the insertion picker when re-selecting the current article by %s",
		async (input) => {
			mockArticlePath = "docs/a.md";
			mockRouterPath = "/docs/ru/a.md";
			const rowItem = item("docs", "a.md");
			mockRouterQuery = { materialUsage: JSON.stringify({ ...rowItem.target, workspacePath: mockWorkspace }) };
			window.history.replaceState(null, "", mockRouterPath);
			mockState.groups = groups(rowItem);
			const PickerScene = () => {
				const [open, setOpen] = useState(true);
				return (
					<DropdownMenu onOpenChange={setOpen} open={open}>
						<DropdownMenuTrigger asChild>
							<button type="button">Вставка</button>
						</DropdownMenuTrigger>
						<DropdownMenuContent aria-label="Вставка">
							<Scene onSelect={() => setOpen(false)} surface="local" />
						</DropdownMenuContent>
					</DropdownMenu>
				);
			};
			render(<PickerScene />);
			const menu = await openMenu();
			const row = within(menu).getByRole("menuitem");
			act(() => row.focus());
			if (input === "pointer") fireEvent.click(row);
			else fireEvent.keyDown(row, { key: input });
			await waitFor(() => expect(screen.queryByRole("menu", { name: "Вставка" })).toBeNull());
			expect(mockNavigate).toHaveBeenCalledTimes(1);
			await waitFor(() => expect(mockHighlight).toHaveBeenCalledTimes(1));
		},
	);

	test.each([true, false])(
		"handles the trigger's temporary parent focus with content hovered=%s",
		async (hovered) => {
			mockState.groups = groups(item("docs", "a.md"));
			render(<Scene surface="local" />);
			const content = await openMenu();
			const trigger = screen.getByRole("menuitem", { name: "Посмотреть использования" });
			const result = within(content).getByRole("menuitem");
			const matches = jest
				.spyOn(content, "matches")
				.mockImplementation((selector) => selector === ":hover" && hovered);
			try {
				act(() => trigger.focus());
				const leave = new MouseEvent("pointerout", {
					bubbles: true,
					relatedTarget: result,
					clientX: 500,
					clientY: 300,
				});
				Object.defineProperty(leave, "pointerType", { value: "mouse" });
				fireEvent(trigger, leave);
				expect(result.isConnected).toBe(hovered);
			} finally {
				matches.mockRestore();
			}
		},
	);

	test.each<[MaterialUsageDiagnostic["reason"] | undefined, string, string]>([
		["content-unavailable", "Не удалось прочитать часть статей или используемых ими материалов.", "Проверьте"],
		["catalog-unavailable", "Не удалось открыть каталог.", "подключение и права доступа"],
		["changed", "Каталог изменился во время проверки.", "сохранены"],
		[undefined, "Не удалось завершить проверку каталога.", "доступны ли его статьи"],
	])("explains %s and the next action when a failed catalog receives focus", async (reason, explanation, action) => {
		mockState = {
			status: "partial",
			groups: [],
			failedCatalogs: [
				{
					name: "broken",
					title: "Непроверенный каталог",
					pathname: "/broken",
					...(reason
						? { diagnostic: { reason, articles: [{ title: "Проблемная статья", pathname: "/broken/a" }] } }
						: {}),
				},
			],
		};
		render(<Scene />);
		const menu = await openMenu();
		act(() => within(menu).getByRole("menuitem", { name: "Непроверенный каталог" }).focus());
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toContain(explanation);
		expect(tooltip.textContent).toContain(action);
		if (reason) expect(tooltip.textContent).toContain("Проблемная статья");
	});

	test.each([
		[UiLanguage.ru, "Не удалось проверить"],
		[UiLanguage.en, "Could not check"],
	])("separates unchecked catalogs from confirmed usages in %s", async (language, label) => {
		mockLanguage = language;
		mockState = {
			status: "partial",
			groups: groups(item("docs", "a.md")),
			failedCatalogs: [
				{ name: "unrelated", title: "Другой каталог", pathname: "/unrelated" },
				{ name: "docs", title: "Каталог", pathname: "/docs" },
			],
		};
		render(<Scene />);
		const menu = await openMenu();
		const sections = within(menu).getAllByRole("group");
		expect(sections.map((section) => section.getAttribute("aria-label"))).toEqual(["Каталог", label]);
		expect(within(sections[0]).getAllByRole("menuitem")).toHaveLength(1);
		expect(within(sections[0]).queryByText("Другой каталог")).toBeNull();
		expect(within(sections[1]).getByText(label)).toBeTruthy();
		expect(within(sections[1]).getByRole("menuitem", { name: "Другой каталог" }).getAttribute("href")).toBe(
			"/unrelated",
		);
		expect(within(menu).getByRole("separator")).toBeTruthy();
	});

	test.each(["pointer", "Enter", " "])("opens a failed catalog by %s through its canonical route", async (input) => {
		const pathname = "/gitlab.example/team/docs/feature%2Fnext/-/";
		mockState = {
			status: "partial",
			groups: [],
			failedCatalogs: [
				{ name: "first", title: "Одинаковый каталог", pathname: "/first" },
				{ name: "second", title: "Одинаковый каталог", pathname },
			],
		};
		render(<Scene />);
		const menu = await openMenu();
		const row = within(menu).getByRole("menuitem", { name: "Одинаковый каталог (second)" });
		expect(within(menu).getByRole("status").contains(row)).toBe(false);
		const first = within(menu).getByRole("menuitem", { name: "Одинаковый каталог (first)" });
		act(() => first.focus());
		fireEvent.keyDown(first, { key: "ArrowDown" });
		await waitFor(() => expect(document.activeElement).toBe(row));
		if (input === "pointer") fireEvent.click(row);
		else fireEvent.keyDown(row, { key: input });
		await waitFor(() => expect(screen.queryByTestId("sub-content")).toBeNull());
		expect(mockNavigate).toHaveBeenCalledWith(expect.objectContaining({ pathname }));
		expect(mockNavigate).toHaveBeenCalledTimes(1);
		expect(mockHighlight).not.toHaveBeenCalled();
	});

	test("disambiguates identical titles across confirmed and failed sections and falls back to pathname for untitled failed articles", async () => {
		mockState = {
			status: "partial",
			groups: groups(item("docs", "a.md")),
			failedCatalogs: [
				{
					name: "docs-copy",
					title: "Каталог",
					pathname: "/docs-copy",
					diagnostic: {
						reason: "content-unavailable",
						articles: [{ title: "", pathname: "/docs-copy/untitled" }],
					},
				},
			],
		};
		render(<Scene />);
		const menu = await openMenu();
		const sections = within(menu).getAllByRole("group");
		expect(sections[0].getAttribute("aria-label")).toBe("Каталог (docs)");
		const failedRow = within(sections[1]).getByRole("menuitem", { name: "Каталог (docs-copy)" });
		act(() => failedRow.focus());
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toContain("/docs-copy/untitled");
	});

	test.each([
		[
			UiLanguage.ru,
			"Проверены не все каталоги",
			"Список использований может быть неполным.",
			"Проверены статьи текущего каталога.",
		],
		[
			UiLanguage.en,
			"Some catalogs have not been checked",
			"Some usages may be missing.",
			"Articles in the current catalog have been checked.",
		],
	])("shows concise partial and local empty messages in %s", async (language, title, body, localEmpty) => {
		mockLanguage = language;
		mockState.status = "partial";
		const view = render(<Scene surface="local" />);
		const menu = await openMenu();
		expect(within(menu).getByRole("status").textContent).toBe(`${title}${body}`);
		mockState.status = "complete";
		view.rerender(<Scene surface="local" />);
		expect(within(menu).getByRole("status").textContent).toContain(localEmpty);
		expect(within(menu).getByRole("status").textContent).not.toMatch(/снова|откройте|reopen/i);
	});

	test("re-highlights the current article under a non-empty basePath when re-selecting the same query", async () => {
		const rowItem = item("docs", "a.md");
		mockArticlePath = "docs/previous.md";
		mockRouterBasePath = "/docs";
		mockRouterPath = "/docs/ru/a.md";
		mockRouterQuery = { materialUsage: JSON.stringify({ ...rowItem.target, workspacePath: mockWorkspace }) };
		window.history.replaceState(null, "", `/docs${mockRouterPath}`);
		mockState.groups = groups(rowItem);
		render(<Scene />);
		const menu = await openMenu();
		fireEvent.click(within(menu).getByRole("menuitem"));
		await waitFor(() => expect(mockHighlight).toHaveBeenCalledTimes(1));
		expect(mockHighlight.mock.calls[0][1].articlePath).toBe("docs/a.md");
		expect(mockHighlight.mock.calls[0][3]).toBe("/docs/ru/a.md");
	});

	test("re-highlights the current article for scoped %2F material paths even when router.query was double-decoded", async () => {
		const scopedMaterial = {
			kind: "template" as const,
			owner: "tools:refs%2Fremotes%2Forigin%2Fmaster",
			path: ".workspace/tools:refs%2Fremotes%2Forigin%2Fmaster/templates/page.md",
		};
		const rowItem: MaterialUsageItem = {
			...item("docs", "a.md"),
			target: {
				...item("docs", "a.md").target,
				material: scopedMaterial,
				selectionReference: { kind: "template", id: "page", scope: "workspace", lookedUpIn: "docs" },
			},
		};
		const encoded = encodeURIComponent(JSON.stringify({ ...rowItem.target, workspacePath: mockWorkspace }));
		mockRouterPath = "/docs/ru/a.md";
		mockRouterQuery = {
			materialUsage: new URLSearchParams(decodeURI(`materialUsage=${encoded}`)).get("materialUsage"),
		};
		window.history.replaceState(null, "", `${mockRouterPath}?materialUsage=${encoded}`);
		mockState.groups = groups(rowItem);
		render(<Scene surface="template" />);
		const menu = await openMenu();
		fireEvent.click(within(menu).getByRole("menuitem"));
		await waitFor(() => expect(mockHighlight).toHaveBeenCalledTimes(1));
		expect(mockHighlight.mock.calls[0][0].material).toEqual(scopedMaterial);
	});

	test.each(["pointer", "Enter", " "])("selects once by %s and restores actions focus", async (input) => {
		const onSelect = jest.fn();
		mockState.groups = groups(item("docs", "a.md"));
		render(<Scene onSelect={onSelect} />);
		const menu = await openMenu();
		const row = within(menu).getByRole("menuitem");
		act(() => row.focus());
		if (input === "pointer") fireEvent.click(row);
		else fireEvent.keyDown(row, { key: input });
		await waitFor(() => expect(screen.queryByTestId("sub-content")).toBeNull());
		expect(mockNavigate).toHaveBeenCalledTimes(1);
		expect(onSelect).toHaveBeenCalledTimes(1);
		expect(mockNavigate.mock.calls[0][0].pathname).toBe("/docs/ru/a.md");
		expect(JSON.parse(mockNavigate.mock.calls[0][0].query.materialUsage)).toEqual({
			...mockState.groups[0].items[0].target,
			workspacePath: "/workspace",
		});
		await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Действия" })));
	});

	test("keeps the existing row and its focus while portions and terminal arrive", async () => {
		mockState.groups = groups(item("docs", "a.md"));
		const view = render(<Scene />);
		const menu = await openMenu();
		const row = within(menu).getByRole("menuitem");
		act(() => row.focus());
		mockState = {
			...mockState,
			groups: groups(item("docs", "a.md"), item("docs", "b.md", ContentLanguage.en), item("other", "c.md")),
		};
		view.rerender(<Scene />);
		expect(within(menu).getAllByRole("menuitem")[0]).toBe(row);
		expect(document.activeElement).toBe(row);
		mockState = { ...mockState, status: "complete" };
		view.rerender(<Scene />);
		expect(document.activeElement).toBe(row);
		expect(within(menu).queryByRole("status")).toBeNull();
	});

	test.each(["material", "workspace"])("closes the old menu when %s changes", async (change) => {
		const view = render(<Scene />);
		await openMenu();
		if (change === "workspace") mockWorkspace = "/other";
		view.rerender(<Scene id={change === "material" ? "new" : "shared"} />);
		await waitFor(() => expect(screen.queryByTestId("sub-content")).toBeNull());
		expect(mockUsages.mock.calls.at(-1)[0]).toBe(false);
	});

	test("uses English messages and fallback catalog names", async () => {
		mockLanguage = UiLanguage.en;
		mockState.groups = groups(item("docs", "a.md"));
		mockState.groups[0].catalog.title = "";
		const view = render(<Scene surface="template" />);
		const menu = await openMenu();
		expect(within(menu).getByRole("status").textContent).toBe("Checking usages…");
		expect(within(menu).getByRole("group", { name: "docs" })).toBeTruthy();
		mockState = { status: "complete", groups: [], failedCatalogs: [] };
		view.rerender(<Scene surface="template" />);
		expect(within(menu).getByRole("status").textContent).toBe("Template is not used in any articles");
	});
});

const usageStream = () => {
	type Chunk = { value?: Uint8Array; done: boolean };
	const chunks: Chunk[] = [];
	let waiting: (chunk: Chunk) => void;
	const emit = (chunk: Chunk) => {
		if (!waiting) return void chunks.push(chunk);
		const resolve = waiting;
		waiting = undefined;
		resolve(chunk);
	};
	const reader = {
		read: jest.fn(() =>
			chunks.length
				? Promise.resolve(chunks.shift())
				: new Promise<Chunk>((resolve) => {
						waiting = resolve;
					}),
		),
		cancel: jest.fn(async () => emit({ done: true })),
		releaseLock: jest.fn(),
	} as unknown as NDJsonReadStream;
	return {
		response: { ok: true, body: { getReader: () => reader } },
		push: (event: MaterialUsageEvent) =>
			emit({ value: new TextEncoder().encode(`${JSON.stringify(event)}\n`), done: false }),
	};
};

describe("usage request lifetime through dropdowns", () => {
	beforeEach(() => {
		reset();
		mockLiveRequests = true;
	});

	test.each<Exclude<MaterialUsagesState["status"], "idle">>(["loading", "complete", "partial"])(
		"keeps the %s pass across pointer leave and return until parent actions close",
		async (status) => {
			const first = usageStream();
			const second = usageStream();
			mockFetch.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
			render(<Scene />);
			let content = await openMenu();
			await act(async () => first.push(groups(item("docs", "a.md"))[0]));
			if (status !== "loading") await act(async () => first.push({ type: status, failedCatalogs: [] }));
			expect(within(content).getByRole("menuitem").textContent).toContain("Статья");
			const signal: AbortSignal = mockFetch.mock.calls[0][6];
			const trigger = screen.getByRole("menuitem", { name: "Посмотреть использования" });
			for (let attempt = 0; attempt < 2; attempt++) {
				act(() => trigger.focus());
				const leave = new MouseEvent("pointerout", { bubbles: true, relatedTarget: content });
				Object.defineProperty(leave, "pointerType", { value: "mouse" });
				fireEvent(trigger, leave);
				await waitFor(() => expect(screen.queryByTestId("sub-content")).toBeNull());
				expect(signal.aborted).toBe(false);
				fireEvent.keyDown(trigger, { key: "ArrowRight" });
				content = await screen.findByTestId("sub-content");
				expect(within(content).getByRole("menuitem").textContent).toContain("Статья");
				expect(mockFetch).toHaveBeenCalledTimes(1);
			}
			if (status === "loading") {
				await act(async () => first.push(groups(item("other", "b.md"))[0]));
				expect(within(content).getAllByRole("menuitem")).toHaveLength(2);
			}
			fireEvent.keyDown(screen.getByRole("button", { name: "Действия", hidden: true }), { key: "Enter" });
			await waitFor(() => expect(screen.queryAllByRole("menuitem")).toHaveLength(0));
			expect(signal.aborted).toBe(true);
			const refreshed = await openMenu();
			await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
			expect(within(refreshed).queryByRole("menuitem")).toBeNull();
			expect(within(refreshed).getByRole("status").textContent).toContain("Проверяем использования…");
		},
	);

	test.each(["material", "reference", "workspace"])("discards the previous pass when %s changes", async (change) => {
		const first = usageStream();
		const second = usageStream();
		mockFetch.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
		const view = render(<Scene />);
		await openMenu();
		await act(async () => first.push(groups(item("docs", "a.md"))[0]));
		const signal: AbortSignal = mockFetch.mock.calls[0][6];
		if (change === "workspace") mockWorkspace = "/other";
		view.rerender(
			<Scene
				id={change === "reference" ? "new" : "shared"}
				surface={change === "material" ? "template" : "fragment"}
			/>,
		);
		await waitFor(() => expect(screen.queryByTestId("sub-content")).toBeNull());
		expect(signal.aborted).toBe(true);
		fireEvent.keyDown(screen.getByRole("menuitem", { name: "Посмотреть использования" }), { key: "ArrowRight" });
		const menu = await screen.findByTestId("sub-content");
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
		expect(within(menu).queryByRole("menuitem")).toBeNull();
		expect(JSON.parse(mockFetch.mock.calls[1][1])).toEqual(
			expect.objectContaining({
				material: expect.objectContaining({ kind: change === "material" ? "template" : "fragment" }),
				workspacePath: mockWorkspace,
				selectionReference: expect.objectContaining({ id: change === "reference" ? "new" : "shared" }),
			}),
		);
	});

	test("starts a fresh pass when a standalone root menu reopens", async () => {
		mockFetch.mockResolvedValueOnce(usageStream().response).mockResolvedValueOnce(usageStream().response);
		render(
			<TooltipProvider>
				<FragmentUsages fragmentId="shared" trigger={<button type="button">Использования</button>} />
			</TooltipProvider>,
		);
		const trigger = screen.getByRole("button", { name: "Использования" });
		fireEvent.keyDown(trigger, { key: "Enter" });
		const content = await screen.findByRole("menu");
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
		const signal: AbortSignal = mockFetch.mock.calls[0][6];
		fireEvent.keyDown(content, { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		expect(signal.aborted).toBe(true);
		fireEvent.keyDown(trigger, { key: "Enter" });
		await screen.findByRole("menu");
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
	});

	test("starts fresh when parent actions reopen while their closing content stays mounted", async () => {
		const computedStyle = window.getComputedStyle.bind(window);
		const animation = jest.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
			const style = computedStyle(element, pseudo);
			if (element.hasAttribute("data-dropdown-menu-content"))
				Object.defineProperty(style, "animationName", {
					get: () => (element.getAttribute("data-state") === "closed" ? "exit" : "enter"),
				});
			return style;
		});
		const first = usageStream();
		mockFetch.mockResolvedValueOnce(first.response).mockResolvedValueOnce(usageStream().response);
		const view = render(<Scene />);
		try {
			const content = await openMenu();
			await act(async () => first.push(groups(item("docs", "a.md"))[0]));
			const trigger = screen.getByRole("menuitem", { name: "Посмотреть использования" });
			const signal: AbortSignal = mockFetch.mock.calls[0][6];
			fireEvent.keyDown(screen.getByRole("button", { name: "Действия", hidden: true }), { key: "Enter" });
			expect(trigger.isConnected).toBe(true);
			expect(signal.aborted).toBe(true);
			fireEvent.keyDown(screen.getByRole("button", { name: "Действия", hidden: true }), { key: "Enter" });
			fireEvent.keyDown(trigger, { key: "ArrowRight" });
			const refreshed = await screen.findByTestId("sub-content");
			expect(refreshed).not.toBe(content);
			await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
			expect(within(refreshed).queryByRole("menuitem")).toBeNull();
		} finally {
			view.unmount();
			animation.mockRestore();
		}
	});
});
