import CloneFields from "@ext/git/actions/Source/components/CloneFields";
import GitPaginatedProjectList from "@ext/git/actions/Source/Git/logic/GitPaginatedProjectList";
import type GitSourceApi from "@ext/git/actions/Source/GitSourceApi";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { SelectFormSchemaType } from "@ext/storage/logic/SourceDataProvider/model/SelectSourceFormSchema";
import { act, render, screen } from "@testing-library/react";
import type { UseFormReturn } from "react-hook-form";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/hooks/useMediaQuery", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => false,
}));
jest.mock("@ui-kit/LazySearchSelect", () => ({
	LazySearchSelect: ({ options }: { options: { label: string }[] }) => (
		<output data-testid="repository-options">{JSON.stringify(options.map((option) => option.label))}</output>
	),
}));

const form = {
	watch: () => undefined,
	resetField: jest.fn(),
} as unknown as UseFormReturn<SelectFormSchemaType>;

const api = {
	defaultPerPage: 30,
	getPageProjects: async () => [
		{
			repDatas: [{ path: "OlesyaTest/Catalog1", lastActivity: 0 }],
			page: 1,
			totalPages: 1,
			totalPathsCount: undefined,
		},
	],
} as unknown as GitSourceApi;

const renderFields = (list: GitPaginatedProjectList) => (
	<CloneFields
		form={form}
		gitPaginatedProjectList={list}
		name="repository"
		onBlur={jest.fn()}
		onChange={jest.fn()}
		ref={jest.fn()}
		// a fresh arrow per render, as SelectGitHubStorageDataFields passes it
		repositoryFilter={(repository) => repository.path.startsWith("OlesyaTest")}
		source={{} as GitSourceData}
		value={undefined}
	/>
);

describe("CloneFields", () => {
	it("показывает репозиторий один раз после перерисовки родителя", async () => {
		const list = new GitPaginatedProjectList(api);
		const { rerender } = render(renderFields(list));
		await act(async () => {});

		rerender(renderFields(list));
		await act(async () => {});

		expect(JSON.parse(screen.getByTestId("repository-options").textContent)).toEqual(["OlesyaTest/Catalog1"]);
	});

	it("не дает замененному списку перезаписать новый, когда тот догружает страницы позже", async () => {
		let resolveOldPages: (pages: unknown) => void;
		const oldApi = {
			defaultPerPage: 1,
			getPageProjects: async (from: number) =>
				from === 1
					? [
							{
								repDatas: [{ path: "OlesyaTest/Catalog1", lastActivity: 0 }],
								page: 1,
								totalPages: 2,
								totalPathsCount: 2,
							},
						]
					: new Promise((resolve) => {
							resolveOldPages = resolve;
						}),
		} as unknown as GitSourceApi;
		const newApi = {
			defaultPerPage: 30,
			getPageProjects: async () => [
				{
					repDatas: [
						{ path: "OlesyaTest/Catalog1", lastActivity: 0 },
						{ path: "OlesyaTest/Catalog2", lastActivity: 0 },
						{ path: "OlesyaTest/Added", lastActivity: 0 },
					],
					page: 1,
					totalPages: 1,
					totalPathsCount: undefined,
				},
			],
		} as unknown as GitSourceApi;

		const { rerender } = render(renderFields(new GitPaginatedProjectList(oldApi)));
		await act(async () => {});

		rerender(renderFields(new GitPaginatedProjectList(newApi)));
		await act(async () => {});

		await act(async () => {
			resolveOldPages([{ repDatas: [{ path: "OlesyaTest/Catalog2", lastActivity: 0 }], page: 2 }]);
		});

		expect(JSON.parse(screen.getByTestId("repository-options").textContent)).toEqual([
			"OlesyaTest/Catalog1",
			"OlesyaTest/Catalog2",
			"OlesyaTest/Added",
		]);
	});
});
