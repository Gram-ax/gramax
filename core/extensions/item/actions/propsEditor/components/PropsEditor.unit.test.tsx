import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { PropsEditorView as PropsEditor } from "./PropsEditor";

let mockShowQuiz = false;

jest.mock("@ext/settings/components/shared", () => {
	const react = require("react");
	const { useController, useFormContext } = require("react-hook-form");
	const search = jest.requireActual("@ext/settings/components/shared/searchSettings");
	const passThrough = ({ children }: { children: ReactNode }) => react.createElement("div", null, children);

	const SettingsFormField = ({
		name,
		title,
		render,
	}: {
		name: string;
		title: string;
		render: (field: unknown, fieldState: unknown) => ReactNode;
	}) => {
		const form = useFormContext();
		const { field, fieldState } = useController({ name, control: form.control });
		return react.createElement(
			"label",
			null,
			title,
			render(field, fieldState),
			fieldState.error ? react.createElement("span", { role: "alert" }, fieldState.error.message) : null,
		);
	};

	return {
		...search,
		SettingsFormField,
		SettingsRow: ({ label, control }: { label: ReactNode; control: ReactNode }) =>
			react.createElement("div", null, label, control),
		SettingsLayout: ({ navigation, children }: { navigation: ReactNode; children: ReactNode }) =>
			react.createElement("div", null, navigation, children),
		SettingsScrollArea: react.forwardRef(passThrough),
		SettingsSearchInput: () => null,
		SettingsSearchResults: () => null,
		SettingsWindowHeader: () => null,
		settingsLabelClassName: "",
		useRevealSetting: () => ({ rootRef: { current: null }, scrollRef: { current: null }, reveal: () => {} }),
	};
});

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@ext/quiz/hooks/useShowQuizSettings", () => ({
	useShowQuizSettings: () => mockShowQuiz,
}));
jest.mock("@ext/enterprise/notifications/subscriptions/useNotificationPermissions", () => ({
	useNotificationPermissions: () => ({
		canManagePersonalSubscription: false,
		canManageSubscribers: false,
		canBroadcast: false,
	}),
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		fetch: async (url: string) => ({ ok: true, json: async () => (url === "taken-aliases" ? ["taken"] : []) }),
	},
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getArticleBrotherFileNames: () => "brother-file-names",
		getArticleTakenAliases: () => "taken-aliases",
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) =>
		selector({ data: { name: "catalog", behavior: {} } }),
}));

jest.mock("@core-ui/hooks/useEditorUrl", () => ({ useEditorUrl: () => "" }));

type MockSidebarItem = { type: "button" | "title"; key: string; label: string; children?: MockSidebarItem[] };

jest.mock("@ext/settings/components/AppSettingsSidebarTabsRenderer", () => {
	const react = require("react");
	const tab = (item: MockSidebarItem, active: string, onChange: (key: string) => void) =>
		item.type === "title"
			? react.createElement("span", { key: item.key }, item.label)
			: react.createElement(
					"button",
					{
						"aria-pressed": active === item.key,
						key: item.key,
						onClick: () => onChange(item.children?.[0].key ?? item.key),
						type: "button",
					},
					item.label,
				);
	return {
		AppSettingsSidebarTabsRenderer: ({
			items,
			active,
			onChange,
		}: {
			items: MockSidebarItem[];
			active: string;
			onChange: (key: string) => void;
		}) =>
			react.createElement(
				"nav",
				null,
				items.flatMap((item) => [item, ...(item.children ?? [])]).map((item) => tab(item, active, onChange)),
			),
	};
});

jest.mock("@ui-kit/AlertDialog", () => ({ UnsavedChanges: () => null }));

jest.mock("@ext/localization/actions/OtherLanguagesPresentWarning", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children, action }: { children: ReactNode; action: () => void }) =>
		require("react").cloneElement(children, { onClick: () => action() }),
}));

jest.mock("@ui-kit/SettingsWindow", () => {
	const react = require("react");
	return {
		SettingsWindow: ({ sidebarTabs, mainContent }: { sidebarTabs: ReactNode; mainContent: ReactNode }) =>
			react.createElement("div", null, sidebarTabs, mainContent),
		SettingsForm: ({
			form,
			onSubmit,
			primaryButton,
			children,
		}: {
			form: object;
			onSubmit: () => void;
			primaryButton: ReactNode;
			children: ReactNode;
		}) => {
			const { FormProvider } = require("react-hook-form");
			return react.createElement(
				FormProvider,
				form,
				react.createElement("form", { onSubmit }, children, primaryButton),
			);
		},
		SettingsSection: ({ title, children }: { title: string; children: ReactNode }) =>
			react.createElement("section", null, react.createElement("h2", null, title), children),
	};
});

jest.mock("@ui-kit/Form", () => {
	const react = require("react");
	const { FormProvider, useController, useFormContext } = require("react-hook-form");

	const FormField = ({
		name,
		title,
		control,
	}: {
		name: string;
		title: string;
		control: (props: { field: unknown; fieldState: unknown }) => ReactNode;
	}) => {
		const form = useFormContext();
		const { field, fieldState } = useController({ name, control: form.control });
		return react.createElement(
			"label",
			null,
			title,
			control({ field, fieldState }),
			fieldState.error ? react.createElement("span", { role: "alert" }, fieldState.error.message) : null,
		);
	};

	return {
		Form: ({ children, asChild: _asChild, ...methods }: { children: ReactNode; asChild?: boolean }) =>
			react.createElement(FormProvider, methods, children),
		FormField,
		FormFooter: ({ primaryButton }: { primaryButton: ReactNode }) =>
			react.createElement("div", null, primaryButton),
	};
});

jest.mock("@ui-kit/Input", () => ({
	Input: require("react").forwardRef((props: object, ref: unknown) =>
		require("react").createElement("input", { ...props, ref }),
	),
}));

jest.mock("@ui-kit/Textarea", () => ({
	Textarea: require("react").forwardRef((props: object, ref: unknown) =>
		require("react").createElement("textarea", { ...props, ref }),
	),
}));

jest.mock("@ext/item/actions/propsEditor/components/UrlInputControl", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: require("react").forwardRef(({ prefix: _prefix, ...props }: { prefix: unknown }, ref: unknown) =>
		require("react").createElement("input", { ...props, ref }),
	),
}));

jest.mock("@ui-kit/Switch", () => ({ SwitchField: () => null }));
jest.mock("@ui-kit/Loader", () => ({ Loader: () => null }));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));

jest.mock("@ui-kit/Tooltip", () => ({
	Tooltip: () => null,
	TextOverflowTooltip: ({ children }: { children: ReactNode }) => children,
	TooltipContent: () => null,
	TooltipTrigger: () => null,
}));

jest.mock("@ui-kit/Button", () => ({
	Button: ({
		children,
		type,
		onClick,
		disabled,
	}: {
		children: ReactNode;
		type?: "button" | "submit";
		onClick?: () => void;
		disabled?: boolean;
	}) => require("react").createElement("button", { type, onClick, disabled }, children),
	IconButton: () => null,
}));

jest.mock("@ext/item/actions/propsEditor/components/AliasesInput", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ value, onChange }: { value: string[]; onChange: (aliases: string[]) => void }) => {
		const react = require("react");
		const [draft, setDraft] = react.useState("");
		return react.createElement(
			"div",
			null,
			react.createElement("input", {
				"aria-label": "new-alias",
				onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
				value: draft,
			}),
			react.createElement("button", { onClick: () => onChange([...value, draft]), type: "button" }, "add-alias"),
		);
	},
}));

jest.mock("@ext/quiz/components/QuizPassingSection", () => ({
	QuizPassingSection: ({ form }: { form: { setValue: (name: string, value: unknown, options: object) => void } }) =>
		require("react").createElement(
			"button",
			{ onClick: () => form.setValue("quiz.mode", "survey", { shouldDirty: true }), type: "button" },
			"make-survey",
		),
}));

const ITEM = {
	title: "Old title",
	fileName: "old-title",
	description: "",
	logicPath: "catalog/old-title",
	ref: { path: "catalog/old-title.md" },
	aliases: [],
} as unknown as ClientArticleProps;

const ITEM_LINK = { ref: { path: "catalog/old-title.md" } } as unknown as ItemLink;

const renderEditor = async (
	submit = jest.fn(async (_data: PropsEditorFormValues) => {}),
	searchPhrases: string[] = [],
) => {
	render(
		<PropsEditor
			isCategory={false}
			isCurrentItem
			item={{ ...ITEM, searchPhrases }}
			itemLink={ITEM_LINK}
			onClose={jest.fn()}
			setItemLink={jest.fn()}
			submit={submit}
		/>,
	);
	await act(async () => {});
	return submit;
};

const openTab = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));

const addAlias = (alias: string) => {
	fireEvent.change(screen.getByLabelText("new-alias"), { target: { value: alias } });
	fireEvent.click(screen.getByText("add-alias"));
};

describe("PropsEditor", () => {
	beforeEach(() => {
		mockShowQuiz = false;
	});

	it("hides the quiz tab for an article without quiz blocks", async () => {
		await renderEditor();

		expect(screen.queryByRole("button", { name: "forms.article-edit-props.tabs.general" })).not.toBeNull();
		expect(screen.queryByRole("button", { name: "forms.article-edit-props.tabs.aliases" })).not.toBeNull();
		expect(screen.queryByRole("button", { name: "forms.article-edit-props.tabs.quiz" })).toBeNull();
	});

	it("shows the quiz tab for a quiz article", async () => {
		mockShowQuiz = true;
		await renderEditor();

		openTab("forms.article-edit-props.tabs.quiz");

		expect(screen.getByText("make-survey")).toBeTruthy();
	});

	it("keeps values entered on one tab after switching to another", async () => {
		await renderEditor();

		fireEvent.change(screen.getByDisplayValue("Old title"), { target: { value: "New title" } });
		openTab("forms.article-edit-props.tabs.aliases");
		openTab("forms.article-edit-props.tabs.general");

		expect(screen.getByDisplayValue("New title")).toBeTruthy();
	});

	it("submits values from every tab with one save", async () => {
		mockShowQuiz = true;
		const submit = await renderEditor();

		fireEvent.change(screen.getByDisplayValue("Old title"), { target: { value: "New title" } });
		openTab("forms.article-edit-props.tabs.quiz");
		fireEvent.click(screen.getByText("make-survey"));
		openTab("forms.article-edit-props.tabs.aliases");
		addAlias("guide/install");
		fireEvent.click(screen.getByText("save"));

		await waitFor(() => expect(submit).toHaveBeenCalled());
		expect(submit.mock.calls[0][0]).toEqual(
			expect.objectContaining({
				title: "New title",
				fileName: "old-title",
				quiz: { mode: "survey" },
				aliases: ["guide/install"],
			}),
		);
	});

	it("opens the tab that holds an invalid field instead of silently blocking the save", async () => {
		const submit = await renderEditor();

		openTab("forms.article-edit-props.tabs.aliases");
		addAlias("taken");
		openTab("forms.article-edit-props.tabs.general");
		expect(screen.queryByRole("alert")).toBeNull();

		fireEvent.click(screen.getByText("save"));

		await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("taken — alias-taken"));
		const aliasesTab = screen.getByRole("button", { name: "forms.article-edit-props.tabs.aliases" });
		expect(aliasesTab.getAttribute("aria-pressed")).toBe("true");
		expect(submit).not.toHaveBeenCalled();
	});
});

describe("PropsEditor search phrases", () => {
	it.each([{ phrases: ["First", "Second", "Third"] }, { phrases: ["First"] }])(
		"removes all phrases from %j and submits an empty list",
		async ({ phrases }) => {
			const submit = await renderEditor(undefined, phrases);
			for (const phrase of phrases) {
				fireEvent.click(screen.getAllByLabelText("Удалить")[0]);
				expect(screen.queryByText(phrase)).toBeNull();
			}
			fireEvent.click(screen.getByRole("button", { name: "save" }));
			await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ searchPhrases: [] })));
		},
	);
	it("keeps remaining phrases visible and saves them after removal", async () => {
		const submit = await renderEditor(undefined, ["First", "Second", "Third"]);
		fireEvent.click(screen.getAllByLabelText("Удалить")[1]);
		expect(screen.queryByText("Second")).toBeNull();
		expect(screen.getByText("First")).toBeTruthy();
		expect(screen.getByText("Third")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "save" }));
		await waitFor(() =>
			expect(submit).toHaveBeenCalledWith(expect.objectContaining({ searchPhrases: ["First", "Third"] })),
		);
	});
});
