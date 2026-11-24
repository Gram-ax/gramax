import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { render, screen } from "@testing-library/react";
import CardBroken from "./CardBroken";

let mockSource: { sourceType: SourceType } | null = null;
let mockGranted: { workspace: string[]; catalogs: Record<string, string[]> } = { workspace: [], catalogs: {} };

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		useCheckPermission: (permission: { getValues(): string[] }, _workspacePath: string, catalogName?: string) => {
			const granted = catalogName ? (mockGranted.catalogs[catalogName] ?? []) : mockGranted.workspace;
			return granted.some((name) => permission.getValues().includes(name.toLowerCase()));
		},
	},
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => mockSource,
}));
jest.mock("@components/Atoms/DismissableToast", () => ({
	useDismissableToast: () => ({ show: jest.fn(), dismiss: { current: null } }),
}));
jest.mock("@core-ui/hooks/useApi", () => ({ useApi: () => ({ call: jest.fn() }) }));
jest.mock("@ext/git/actions/Clone/logic/useCloneRepo", () => ({ useCloneRepo: () => ({ startClone: jest.fn() }) }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

// The app defines it on window at start-up; the card reads it as a global.
Object.assign(globalThis, { refreshPage: jest.fn() });

const link = { name: "docs", pathname: "gitlab.example/group/docs/master/-/docs" } as CatalogLink;

/** The broken card offers "remove", and "clone again" when the server would accept it. */
const offers = () => {
	render(<CardBroken link={link} />);
	return screen.queryAllByRole("button").length;
};

describe("A catalog whose clone broke, on DocPortal", () => {
	beforeEach(() => {
		mockSource = { sourceType: SourceType.gitLab };
		mockGranted = { workspace: [], catalogs: {} };
	});

	test("a workspace admin may clone it again and remove it", () => {
		mockGranted.workspace = ["ConfigureWorkspace"];
		mockSource = null;

		expect(offers()).toBe(2);
	});

	test("its owner may clone it again from its git storage and remove it", () => {
		mockGranted.catalogs.docs = ["ConfigureCatalog"];

		expect(offers()).toBe(2);
	});

	test("its owner without git storage data may only remove it: the server refuses a clone from nowhere", () => {
		mockGranted.catalogs.docs = ["ConfigureCatalog"];
		mockSource = null;

		expect(offers()).toBe(1);
	});
});
