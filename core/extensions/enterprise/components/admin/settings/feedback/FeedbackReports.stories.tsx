import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { AdminHeaderOutlet } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import type {
	CommentsReportItem,
	CommentThread,
	RatingsReportItem,
	ReportOptionsList,
	ReportOptionsPage,
	ReportQuery,
} from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import FeedbackCommentsComponent from "./comments/FeedbackCommentsComponent";
import FeedbackRatingsComponent from "./ratings/FeedbackRatingsComponent";

const PORTAL = "https://portal.bank.ru";

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const DOKHODNYY = {
	catalog: "vklady",
	catalogTitle: "Вклады",
	article: "osnovnaya-lineyka/dokhodnyy",
	title: "Доходный",
	titlePath: ["Основная линейка"],
	portalUrl: PORTAL,
};

const BLOKIROVKA = {
	catalog: "karty",
	catalogTitle: "Карты",
	article: "debetovye/blokirovka-karty-pri-utere",
	title: "Блокировка карты при утере или краже",
	titlePath: ["Дебетовые карты", "Безопасность"],
	portalUrl: PORTAL,
};

const POPOLNYAEMYY = { ...DOKHODNYY, article: "osnovnaya-lineyka/popolnyaemyy", title: "Пополняемый" };

const RATINGS: RatingsReportItem[] = [
	{
		...POPOLNYAEMYY,
		id: "31",
		author: "Анна Смирнова",
		mail: "anna@bank.ru",
		kind: "scale",
		value: 1,
		reason: "Ставка в таблице не совпадает с приказом",
		at: minutesAgo(9),
		processed: false,
		processedAt: null,
		processedBy: null,
	},
	{
		...BLOKIROVKA,
		id: "30",
		author: "Олег Петров",
		mail: "oleg@bank.ru",
		kind: "yes-no",
		value: 0,
		reason: "Нет шагов для приложения",
		at: minutesAgo(600),
		processed: false,
		processedAt: null,
		processedBy: null,
	},
	{
		...DOKHODNYY,
		id: "29",
		author: "Ирина Котова",
		mail: "kotova@bank.ru",
		kind: "scale",
		value: 5,
		reason: null,
		at: minutesAgo(4320),
		processed: true,
		processedAt: "2026-11-20T09:00:00Z",
		processedBy: { name: "Андрей Администратор" },
	},
];

const COMMENTS: CommentsReportItem[] = [
	{
		...DOKHODNYY,
		id: "12",
		author: "Мария Иванова",
		mail: "maria.ivanova@bank.ru",
		text: "Не нашла, где открыть вклад по промокоду. Подскажите, пожалуйста, в каком разделе это описано и можно ли открыть его в приложении, а не только в отделении.",
		deleted: false,
		replies: 2,
		lastAt: minutesAgo(1),
		processed: false,
		processedAt: null,
		processedBy: null,
	},
	{
		...BLOKIROVKA,
		id: "14",
		author: "Ирина Котова",
		mail: "irina.kotova@bank.ru",
		text: "Спасибо, помогло.",
		deleted: false,
		replies: 0,
		lastAt: minutesAgo(1500),
		processed: true,
		processedAt: "2026-11-20T09:00:00Z",
		processedBy: { name: "Андрей Администратор" },
	},
];

const message = (id: string, name: string, color: string, text: string, minutes: number) => ({
	id,
	author: { name, color },
	text,
	quote: null,
	createdAt: minutesAgo(minutes),
	editedAt: null,
	canEdit: false,
	canDelete: false,
});

const THREADS: Record<string, CommentThread> = {
	"12": {
		...DOKHODNYY,
		thread: {
			...message(
				"12",
				"Мария Иванова",
				"a1b2c3d4",
				"Не нашла, где **открыть вклад по промокоду**. Подскажите:\n\n- в каком разделе это описано;\n- можно ли открыть его *в приложении*, а не только в отделении.",
				5,
			),
			quote: { text: "Вклад открывается по промокоду", before: "", after: "" },
			deleted: false,
			processed: null,
			// Marked before the reply of Мария: the reply shows as new.
			processedAt: minutesAgo(2),
			processedBy: { name: "Андрей Администратор" },
			replies: [
				{
					...message("13", "Олег Петров", "e5f6a7b8", "В разделе «Как открыть», второй абзац.", 3),
					editedAt: minutesAgo(2),
					replyTo: null,
				},
				{ ...message("15", "Мария Иванова", "a1b2c3d4", "Спасибо, нашла.", 1), replyTo: "13" },
			],
		},
	},
	"14": {
		...BLOKIROVKA,
		thread: {
			...message("14", "Ирина Котова", "c9d0e1f2", "Спасибо, помогло.", 1500),
			deleted: false,
			processed: null,
			processedAt: null,
			processedBy: null,
			replies: [],
		},
	},
};

const OPTIONS: Record<ReportOptionsList, ReportOptionsPage> = {
	catalogs: {
		items: [
			{ value: "vklady", label: "Вклады" },
			{ value: "karty", label: "Карты" },
		],
		hasMore: false,
		nextCursor: null,
	},
	articles: {
		items: [
			{
				value: "karty/debetovye/blokirovka-karty-pri-utere",
				label: "Блокировка карты при утере или краже",
				hint: "Карты › Дебетовые карты › Безопасность",
			},
			{ value: "vklady/osnovnaya-lineyka/dokhodnyy", label: "Доходный", hint: "Вклады › Основная линейка" },
			{
				value: "vklady/usloviya/dosrochnoe-rastorzhenie",
				label: "Порядок досрочного расторжения договора вклада",
				hint: "Вклады › Условия и документы › Расторжение и закрытие вклада",
			},
		],
		hasMore: false,
		nextCursor: null,
	},
	authors: {
		items: [
			{ value: "kotova@bank.ru", label: "Ирина Котова", hint: "kotova@bank.ru" },
			{ value: "maria@bank.ru", label: "Мария Иванова", hint: "maria@bank.ru" },
			{ value: "oleg@bank.ru", label: "Олег Петров", hint: "oleg@bank.ru" },
		],
		hasMore: false,
		nextCursor: null,
	},
};

const GES = "https://ges.bank.ru";

// GES filters and orders on the server; the story does the same over its few rows so the controls can be tried.
const pageOf = <T extends RatingsReportItem | CommentsReportItem>(
	rows: T[],
	{ search, catalog, status, order }: ReportQuery,
) => {
	const words = (row: T) => [
		row.title,
		row.catalogTitle,
		...row.titlePath,
		"text" in row ? row.text : (row.reason ?? ""),
	];
	const items = rows.filter(
		(row) =>
			(!search || words(row).some((text) => text.toLowerCase().includes(search.toLowerCase()))) &&
			(!catalog.length || catalog.includes(row.catalog)) &&
			(!status || row.processed === (status === "processed")),
	);
	return { items: order === "asc" ? [...items].reverse() : items, hasMore: false, nextCursor: null };
};

const healthy = async () => true;

const settings = {
	gesUrl: GES,
	settings: { feedback: { enabled: true } },
	isInitialLoading: () => false,
	getTabError: () => null,
	ensureLoaded: async () => {},
	healthcheckDataProvider: healthy,
	getFeedbackRatingsReport: async (query: ReportQuery) => pageOf(RATINGS, query),
	getFeedbackComments: async (query: ReportQuery) => pageOf(COMMENTS, query),
	setFeedbackProcessed: async () => ({
		processedAt: new Date().toISOString(),
		processedBy: { name: "Андрей Администратор" },
	}),
	deleteFeedbackComment: async () => true,
	deleteFeedbackRating: async () => true,
	exportFeedbackReport: async () => new Blob([""]),
	getFeedbackCommentThread: async (id: string) => THREADS[id],
	getFeedbackReportOptions: async (list: ReportOptionsList) => OPTIONS[list],
} as unknown as SettingsContextType;

/** The page as the admin draws it: the title and the filters in one header row, the grid below. */
const withAdminPage: Decorator = (Story) => {
	return (
		<SettingsContext.Provider value={settings}>
			<AdminHeaderProvider>
				<div className="flex h-[36rem] w-[80rem] flex-col">
					{/* The header row of MainContent without its sidebar toggle and close button. */}
					<div className="shrink-0 min-h-[3.75rem] pl-3.5 pt-3 pb-2 pr-3">
						<div className="flex items-center h-10">
							<div className="flex-1 min-w-0">
								<AdminHeaderOutlet />
							</div>
						</div>
					</div>
					<div className="flex-1 min-h-0 p-6">
						<Story />
					</div>
				</div>
			</AdminHeaderProvider>
		</SettingsContext.Provider>
	);
};

const meta = {
	title: "core/extensions/enterprise/admin/settings/feedback/FeedbackReports",
	decorators: [withAdminPage],
	parameters: { layout: "centered" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The standard grid opens a row by its pencil, as the other admin tables do.
const clickRow =
	(text: string) =>
	async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		const row = (await within(canvasElement).findByText(text)).closest("tr");
		if (row) await userEvent.click(within(row).getAllByRole("button")[0]);
	};

/** The discussions of the workspace, a row each, the newest first; a click opens the discussion. */
export const Comments: Story = {
	render: () => <FeedbackCommentsComponent />,
};

/** The filter menu of the admin: catalogs, articles and authors, each searchable. */
export const CommentsFilterMenu: Story = {
	render: () => <FeedbackCommentsComponent />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		// The filter menu is the first button after the search field of the header.
		const search = await within(canvasElement).findByTestId("report-search");
		const filter = within(canvasElement)
			.getAllByRole("button")
			.find((button) => search.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
		if (filter) await userEvent.click(filter);
		const catalogs = await page.findByRole("menuitem", { name: /Каталог|Catalog/ });
		catalogs.focus();
		await userEvent.keyboard("{ArrowRight}");
	},
};

/** A long article in the filter: the menu keeps its width, the label is cut with a hint. */
export const CommentsArticlesMenu: Story = {
	render: () => <FeedbackCommentsComponent />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const search = await within(canvasElement).findByTestId("report-search");
		const filter = within(canvasElement)
			.getAllByRole("button")
			.find((button) => search.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
		if (filter) await userEvent.click(filter);
		const articles = await page.findByRole("menuitem", { name: /Статьи|Articles/ });
		articles.focus();
		await userEvent.keyboard("{ArrowRight}");
	},
};

/** A row clicked: the whole discussion on the side, drawn by the control of the portal. */
export const CommentThreadPanel: Story = {
	render: () => <FeedbackCommentsComponent />,
	play: clickRow("Доходный"),
};

/** The votes of the readers, one a row, the newest first, each with its explanation and whether it is processed. */
export const Ratings: Story = {
	render: () => <FeedbackRatingsComponent />,
};

/** Rows picked: the menu marks them as processed or takes the mark back. */
export const RatingsSelection: Story = {
	render: () => <FeedbackRatingsComponent />,
	play: async ({ canvasElement }) => {
		const [, first, second] = await within(canvasElement).findAllByRole("checkbox");
		await userEvent.click(first);
		await userEvent.click(second);
		await userEvent.click(within(canvasElement).getByRole("button", { name: /Выбрано|Selected/ }));
	},
};
