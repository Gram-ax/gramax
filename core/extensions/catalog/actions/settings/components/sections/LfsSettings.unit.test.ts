/** biome-ignore-all lint/suspicious/noExplicitAny: the stubs stand in for whole ui-kit primitives */
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import { render } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@components/Atoms/TagInputWithKeyboard", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: ({ lockedValues }: { lockedValues?: string[] }) =>
			react.createElement("div", { "data-locked": (lockedValues ?? []).join(" ") }),
	};
});

let mockWorkspace: any;

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => mockWorkspace },
}));

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (s: unknown) => unknown) => selector({ data: { sourceName: "gitHub" } }),
}));

jest.mock("@ext/settings/logic/hooks", () => ({ useSetting: () => ["en"] }));

jest.mock("@ext/storage/logic/utils/getPartSourceDataByStorageName", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => ({ sourceType: "GitHub" }),
}));

jest.mock("@ui-kit/Button", () => ({ IconButton: () => null }));

jest.mock("@ui-kit/Loader", () => {
	const react = require("react");
	return { Loader: (props: any) => react.createElement("span", { "data-testid": "loader", ...props }) };
});

jest.mock("@ui-kit/Switch", () => {
	const react = require("react");
	return {
		Switch: ({
			disabled,
			checked,
			onCheckedChange,
		}: {
			disabled?: boolean;
			checked?: boolean;
			onCheckedChange?: (checked: boolean) => void;
		}) =>
			react.createElement("button", {
				"aria-checked": !!checked,
				disabled,
				onClick: () => onCheckedChange?.(!checked),
				role: "switch",
			}),
	};
});

jest.mock("@ui-kit/Tooltip", () => ({ Tooltip: () => null, TooltipContent: () => null, TooltipTrigger: () => null }));

jest.mock("motion/react", () => {
	const react = require("react");
	return {
		AnimatePresence: ({ children }: { children?: ReactNode }) => children,
		motion: { div: ({ children }: { children?: ReactNode }) => react.createElement("div", null, children) },
	};
});

jest.mock("../CatalogSettingRow", () => {
	const react = require("react");
	return {
		CatalogSettingRow: ({ id, control }: { id: string; control: ReactNode }) =>
			react.createElement("div", { "data-setting-id": id }, control),
		// The field is rendered, not just named: some cases are about what it puts inside its row.
		CatalogSettingField: ({ id, render }: { id: string; render: (field: any) => ReactNode }) =>
			react.createElement("div", { "data-setting-id": id }, render({ value: [], onChange: () => {} })),
	};
});

let mockAuto = true;
let mockLazy = true;

jest.mock("react-hook-form", () => ({
	useWatch: ({ name }: { name: string }) => (name === "lfs.lazy" ? mockLazy : mockAuto),
}));

import { LfsSettings } from "./LfsSettings";

const form = { control: {}, setValue: jest.fn() } as unknown as UseFormReturn<FormData>;

let container: HTMLElement;

const renderSection = (autoLfsChecking = false, lfsKnown = true) => {
	container = render(
		createElement(LfsSettings, { form, autoLfsChecking, lfsKnown, onToggleAutoLfs: jest.fn() }),
	).container;
	return container;
};

const row = (id: string) => container.querySelector(`[data-setting-id="${id}"]`) as HTMLElement;
const switchIn = (id: string) => row(id).querySelector('[role="switch"]') as HTMLButtonElement;
const autoSwitch = () => switchIn("lfs.auto");
const lazySwitch = () => switchIn("lfs.lazy");
const loader = () => container.querySelector('[data-testid="loader"]');

beforeEach(() => {
	form.setValue = jest.fn();
	mockWorkspace = {};
	mockAuto = true;
	mockLazy = true;
});

const settingOrder = () =>
	[...container.querySelectorAll("[data-setting-id]")].map((el) => el.getAttribute("data-setting-id"));

describe("LfsSettings layout", () => {
	it("switched on, shows the switch and the exclusions it owns — the masks it maintains itself stay out", () => {
		renderSection();

		expect(settingOrder()).toEqual(["lfs.auto", "lfs.lazy", "lfs.exclude"]);
	});

	it("switched off, shows the mask list instead: nothing maintains it, so it is the user's again", () => {
		mockAuto = false;

		renderSection();

		expect(settingOrder()).toEqual(["lfs.auto", "lfs.lazy", "lfs.patterns"]);
	});
});

describe("LfsSettings downloads", () => {
	it("shows auto-download off while lazy loading is enabled", () => {
		renderSection();

		expect(lazySwitch().getAttribute("aria-checked")).toBe("false");
	});

	it("turns auto-download on by disabling lazy loading in the form", () => {
		renderSection();

		lazySwitch().click();

		expect(form.setValue).toHaveBeenCalledWith("lfs.lazy", false, { shouldDirty: true });
	});
});

describe("LfsSettings while the enable is being checked", () => {
	it("shows a loader in the switch's row and takes the switch out of reach", () => {
		renderSection(true);

		expect(loader()).toBeTruthy();
		expect(row("lfs.auto").contains(loader())).toBe(true);
		expect(autoSwitch().disabled).toBe(true);
	});

	it("shows no loader and leaves the switch usable when nothing is in flight", () => {
		renderSection(false);

		expect(loader()).toBeNull();
		expect(autoSwitch().disabled).toBe(false);
	});
});

describe("LfsSettings when the catalog's LFS state could not be read", () => {
	it("takes the switch out of reach, so a click cannot enable on a guessed exclusion list", () => {
		renderSection(false, false);

		expect(autoSwitch().disabled).toBe(true);
	});

	it("leaves the switch usable once the state is known", () => {
		renderSection(false, true);

		expect(autoSwitch().disabled).toBe(false);
	});
});

describe("LfsSettings under a workspace that states the auto-LFS policy", () => {
	const ges = (lfs: object) => ({ enterprise: { gesUrl: "https://ges.example" }, git: { lfs } });

	it("reads the switch on and locks it where the workspace asked for the auto-add", () => {
		mockWorkspace = ges({ auto: true });
		mockAuto = false;

		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("true");
		expect(autoSwitch().disabled).toBe(true);
		expect(settingOrder()).toEqual(["lfs.auto", "lfs.lazy", "lfs.exclude"]);
	});

	it("leaves the switch to the catalog where the workspace left it off — off is not a prohibition", () => {
		mockWorkspace = ges({ auto: false });
		mockAuto = true;

		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("true");
		expect(autoSwitch().disabled).toBe(false);
		expect(settingOrder()).toEqual(["lfs.auto", "lfs.lazy", "lfs.exclude"]);
	});

	it("keeps the switch on and locked even where the workspace also owns the masks", () => {
		mockWorkspace = ges({ auto: true, patterns: ["*.png"] });
		mockAuto = false;

		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("true");
		expect(autoSwitch().disabled).toBe(true);
	});

	it("shows the workspace's exclusions in the catalog's list, and lets nobody take them out", () => {
		mockWorkspace = ges({ auto: true, exclude: ["*.psd"] });

		renderSection();

		const locked = container.querySelector("[data-locked]").getAttribute("data-locked").split(" ");
		expect(locked).toContain("*.psd");
		expect(locked).toEqual(expect.arrayContaining(["*.svg", "*.html"]));
	});

	it("leaves the switch to the catalog where the workspace states only exclusions", () => {
		mockWorkspace = ges({ exclude: ["*.psd"] });

		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("true");
		expect(autoSwitch().disabled).toBe(false);
	});

	it("ignores the same policy in a workspace nobody administers", () => {
		mockWorkspace = { git: { lfs: { auto: false } } };
		mockAuto = true;

		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("true");
		expect(autoSwitch().disabled).toBe(false);
	});
});

describe("LfsSettings in a workspace that defines the masks itself", () => {
	it("reads the switch off however `lfs.auto` is stored, and hides the exclusions with it", () => {
		mockWorkspace = { git: { lfs: { patterns: ["*.png"] } } };

		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("false");
		expect(autoSwitch().disabled).toBe(true);
		expect(settingOrder()).toEqual(["lfs.auto", "lfs.lazy", "lfs.patterns"]);
	});

	it("leaves a stored `lfs.auto` reading on where the workspace defines nothing", () => {
		renderSection();

		expect(autoSwitch().getAttribute("aria-checked")).toBe("true");
		expect(row("lfs.exclude")).not.toBeNull();
	});
});
