/** biome-ignore-all lint/style/useNamingConvention: __esModule is jest's ESM interop flag */
import { makeRepo } from "@ext/enterprise/components/admin/settings/__tests__/fixtures";
import type { MemberAggregate } from "@ext/enterprise/components/admin/settings/members/model/Member";
import { RepoCard } from "@ext/enterprise/components/admin/settings/resources/RepoCard";
import { render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/enterprise/components/admin/settings/resources/RepoForm", () => ({ RepoForm: () => null }));
jest.mock("@ext/enterprise/components/admin/settings/resources/hooks/useRepoCard", () => ({
	useRepoCard: () => ({ form: { requestClose: jest.fn() }, repoFormState: { data: { repoId: undefined } } }),
}));
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: {
			resources: [
				{
					id: "dr/test-catalog",
					mainBranch: "master",
					mainBranchProtected: false,
					access: { users: [], groups: [] },
					catalog: { name: "test-catalog", repo: "dr/test-catalog", branch: "master", title: "Автотест" },
				},
			],
		},
	}),
}));

const renderCard = (repo?: ReturnType<typeof makeRepo>) =>
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(RepoCard, {
				aggregate: {} as MemberAggregate,
				onApply: jest.fn(),
				onClose: jest.fn(),
				open: true,
				repo,
				repoCandidates: [],
				showEnterpriseElements: true,
			}),
		),
	);

test("добавление каталога: заголовок без выбранного репозитория", () => {
	renderCard();

	expect(screen.getByRole("heading", { name: "enterprise.admin.resources.adding" })).toBeTruthy();
});

test("редактирование: в заголовке название из .doc-root.yaml и путь под ним", () => {
	renderCard(makeRepo("dr/test-catalog"));

	const heading = screen.getByRole("heading", { name: /Автотест/ });
	expect(within(heading).getByText("dr/test-catalog")).toBeTruthy();
});
