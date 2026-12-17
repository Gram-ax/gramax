import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { StaticSitesLoad } from "../hooks/useStaticSites";
import type { SharePopoverPreferences } from "../model/sharePopoverPreferences";
import type { WebPublishTarget } from "../model/webPublishScope";
import { WebPublishContent } from "./WebPublishContent";

let mockResourceId = "org01/w01/docs";
jest.mock("../hooks/useCatalogResource", () => ({
	useCatalogResource: () => ({ catalog: { name: "docs", title: "Docs" }, resourceId: mockResourceId }),
}));

const mockPlans = { type: ItemType.article, title: "Plans", ref: { path: "docs/prd/cloud/plans.md" } };
const mockCloud = {
	type: ItemType.category,
	title: "Cloud",
	ref: { path: "docs/prd/cloud/_index.md" },
	items: [mockPlans],
};
jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({ useItemLinks: () => [mockCloud] }));

const site = (scopePath: string): StaticSiteState => ({
	scopePath,
	url: `https://${scopePath || "catalog"}.sites.example.com/docs`,
	branch: "main",
	searchIndexing: false,
	activeBuild: null,
	lastFailure: null,
});

const mockPublish = jest.fn();
const mockUnpublish = jest.fn();
let mockLoad: StaticSitesLoad = { status: "loaded", sites: [site(""), site("prd/cloud")] };
jest.mock("../hooks/useStaticSites", () => ({
	useStaticSites: () => ({
		load: mockLoad,
		isRequesting: false,
		publish: mockPublish,
		unpublish: mockUnpublish,
		reload: jest.fn(),
	}),
}));

jest.mock("./LevelTabs", () => ({
	LevelTabs: ({
		levels,
		onChange,
	}: {
		levels: { level: string; disabled?: boolean; icon?: ReactNode }[];
		onChange: (level: string) => void;
	}) => (
		<>
			{levels.map(({ level, disabled, icon }) => (
				<span key={level}>
					<button disabled={disabled} onClick={() => onChange(level)} type="button">
						{level}
					</button>
					{icon && <span>{`${level} is hosted`}</span>}
				</span>
			))}
		</>
	),
}));

let mockMounts = 0;
jest.mock("./WebPublishCard", () => ({
	WebPublishCard: ({
		target,
		site,
		onPublish,
	}: {
		target: WebPublishTarget;
		site: StaticSiteState | null;
		onPublish: (branch: string, searchIndexing: boolean) => void;
	}) => {
		const [mount] = jest.requireActual<typeof import("react")>("react").useState(() => ++mockMounts);
		return (
			<button onClick={() => onPublish("main", true)} type="button">
				{`${target.titlePath.join(" / ")} at ${target.scopePath || "root"}, site ${site?.url ?? "none"}, mount ${mount}`}
			</button>
		);
	},
}));
jest.mock("./OtherStaticSites", () => ({
	OtherStaticSites: ({ sites }: { sites: StaticSiteState[] }) => (
		<p>{`others: ${sites.map(({ scopePath }) => scopePath || "root").join(", ")}`}</p>
	),
}));

const PREFERENCES: SharePopoverPreferences = {
	tab: "web",
	shareLevel: "catalog",
	exportLevel: "catalog",
	exportFormat: "pdf",
	webPublishLevel: "catalog",
};

const renderContent = (preferences: Partial<SharePopoverPreferences>, itemRefPath?: string) => {
	const onPreferencesChange = jest.fn();
	const props = { itemRefPath, onPreferencesChange, preferences: { ...PREFERENCES, ...preferences } };
	const view = render(<WebPublishContent {...props} />);
	return { ...view, onPreferencesChange, props };
};

afterEach(() => {
	jest.clearAllMocks();
	mockMounts = 0;
	mockResourceId = "org01/w01/docs";
	mockLoad = { status: "loaded", sites: [site(""), site("prd/cloud")] };
});

describe("WebPublishContent", () => {
	it("hosts the section of the open article as its folder and lists the catalog's other sites", () => {
		renderContent({ webPublishLevel: "category" }, "docs/prd/cloud/_index.md");

		const card = screen.getByRole("button", { name: /^Docs \/ Cloud at prd\/cloud/ });
		expect(card.textContent).toContain("site https://prd/cloud.sites.example.com/docs");
		expect(screen.getByText("others: root")).toBeTruthy();

		fireEvent.click(card);
		expect(mockPublish).toHaveBeenCalledWith("prd/cloud", "main", true);
	});

	it("marks the levels of the open page that are hosted", () => {
		mockLoad = {
			status: "loaded",
			sites: [site(""), { ...site("prd/cloud"), activeBuild: { kind: "unpublish", cancelRequested: false } }],
		};
		renderContent({ webPublishLevel: "article" }, "docs/prd/cloud/_index.md");

		expect(screen.getByText("catalog is hosted")).toBeTruthy();
		expect(screen.queryByText("category is hosted")).toBeNull();
		expect(screen.queryByText("article is hosted")).toBeNull();
	});

	it("hosts the article of the section as its own page", () => {
		renderContent({ webPublishLevel: "article" }, "docs/prd/cloud/_index.md");

		expect(screen.getByRole("button", { name: /^Docs \/ Cloud at prd\/cloud\/_index.md, site none/ })).toBeTruthy();
		expect(screen.getByText("others: root, prd/cloud")).toBeTruthy();
	});

	it("falls back to the catalog outside an article and keeps the saved level", () => {
		const { onPreferencesChange } = renderContent({ webPublishLevel: "category" });

		expect(screen.getByRole("button", { name: /^Docs at root/ })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "category" })).toBeNull();
		expect(onPreferencesChange).not.toHaveBeenCalled();
	});

	it("hides the section level for an article outside any section", () => {
		const { onPreferencesChange } = renderContent({}, "docs/prd/cloud/plans.md");

		expect(screen.queryByRole("button", { name: "category" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "article" }));

		expect(onPreferencesChange).toHaveBeenCalledWith({ webPublishLevel: "article" });
	});

	it("starts the sites over for another catalog", () => {
		const { rerender, props } = renderContent({});
		rerender(<WebPublishContent {...props} />);
		expect(screen.getByRole("button", { name: /mount 1$/ })).toBeTruthy();

		mockResourceId = "org01/w01/other";
		rerender(<WebPublishContent {...props} />);

		expect(screen.getByRole("button", { name: /mount 2$/ })).toBeTruthy();
	});
});
