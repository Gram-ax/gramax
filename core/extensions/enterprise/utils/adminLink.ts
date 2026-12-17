import type Query from "@core/Api/Query";
import type { PageParams } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { Page } from "@ext/enterprise/types/Page";

// GES builds these links in services/core/Logic/AdminLink/adminLink.ts and QuizMail/quizAnswersLink.ts — keep the keys in sync.
const ADMIN_PAGE_QUERY_KEY = "admin";
const QUIZ_TEST_QUERY_KEY = "quizTest";

export type AdminLink = { [P in Page]: { page: P; params?: PageParams[P] } }[Page];

const pageParamsFromQuery: { [P in Page]?: (query: Query) => PageParams[P] } = {
	[Page.QUIZ]: (query) => (query[QUIZ_TEST_QUERY_KEY] ? { tests: [query[QUIZ_TEST_QUERY_KEY]] } : undefined),
};

const ADMIN_LINK_QUERY_KEYS = [ADMIN_PAGE_QUERY_KEY, QUIZ_TEST_QUERY_KEY];

const pages = new Set<string>(Object.values(Page));
const isPage = (value: string): value is Page => pages.has(value);

export const hasAdminLink = (query: Query): boolean => ADMIN_LINK_QUERY_KEYS.some((key) => key in query);

export const parseAdminLink = (query: Query): AdminLink | null => {
	const page = query[ADMIN_PAGE_QUERY_KEY];
	if (page === "license") return { page: Page.ABOUT, params: { tab: "license" } };
	if (!page || !isPage(page)) return null;
	return { page, params: pageParamsFromQuery[page]?.(query) } as AdminLink;
};

export const withoutAdminLink = (query: Query): Query =>
	Object.fromEntries(Object.entries(query).filter(([key]) => !ADMIN_LINK_QUERY_KEYS.includes(key)));
