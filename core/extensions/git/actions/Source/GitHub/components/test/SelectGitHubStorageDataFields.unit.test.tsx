import type GitPaginatedProjectList from "@ext/git/actions/Source/Git/logic/GitPaginatedProjectList";
import SelectGitHubStorageDataFields from "@ext/git/actions/Source/GitHub/components/SelectGitHubStorageDataFields";
import type GitHubSourceData from "@ext/git/actions/Source/GitHub/logic/GitHubSourceData";
import type { SelectFormSchemaType } from "@ext/storage/logic/SourceDataProvider/model/SelectSourceFormSchema";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";

const childWindowCallbacks: (() => void)[] = [];
const lists: GitPaginatedProjectList[] = [];

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isRelease: false }, settings: {} } },
}));
jest.mock("@core-ui/ChildWindow/createChildWindow", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (_url: string, _w: number, _h: number, _redirect: string, onClose: () => void) => {
		childWindowCallbacks.push(onClose);
		return Promise.resolve();
	},
}));
jest.mock("@ext/git/actions/Source/makeSourceApi", () => {
	const api = { getInstallations: async () => [] as unknown[] };
	return { useMakeSourceApi: () => api };
});
jest.mock("@ext/git/actions/Source/components/CloneFields", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ gitPaginatedProjectList }: { gitPaginatedProjectList: GitPaginatedProjectList }) => {
		if (!lists.includes(gitPaginatedProjectList)) lists.push(gitPaginatedProjectList);
		return null;
	},
}));
jest.mock("@ext/security/components/User/User2", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@components/Atoms/SpinnerLoader", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@ui-kit/Form", () => ({
	FormField: ({ control }: { control: (props: { field: object }) => ReactNode }) => <>{control({ field: {} })}</>,
}));
jest.mock("@ui-kit/MenuItem", () => ({
	MenuItem: ({ children }: { children: ReactNode }) => <>{children}</>,
	MenuItemAction: () => null,
}));
jest.mock("@ui-kit/Select", () => {
	const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
	return {
		Select: Pass,
		SelectContent: Pass,
		SelectGroup: Pass,
		SelectItem: Pass,
		SelectSeparator: () => null,
		SelectTrigger: Pass,
		SelectValue: () => null,
		SelectOption: ({ onPointerDown }: { onPointerDown: () => void }) => (
			<button data-testid="add-account" onPointerDown={onPointerDown} type="button" />
		),
	};
});

const user = { name: "OlesyaTest", htmlUrl: "https://github.com/OlesyaTest" };
const form = {
	watch: (name: string) => (name === "user" ? user : undefined),
	setValue: jest.fn(),
} as unknown as UseFormReturn<SelectFormSchemaType>;

describe("SelectGitHubStorageDataFields", () => {
	it("после добавления аккаунта строит новый список репозиториев", async () => {
		render(<SelectGitHubStorageDataFields form={form} mode="clone" source={{} as GitHubSourceData} />);
		expect(lists).toHaveLength(1);

		fireEvent.pointerDown(screen.getByTestId("add-account"));
		expect(childWindowCallbacks).toHaveLength(1);
		await act(async () => {
			childWindowCallbacks[0]();
		});

		expect(lists).toHaveLength(2);
		expect(lists[1]).not.toBe(lists[0]);
	});
});
