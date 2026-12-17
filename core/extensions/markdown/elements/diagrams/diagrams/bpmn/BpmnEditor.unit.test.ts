import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";

const XML = "<bpmn:definitions/>";

const mockSetResource = jest.fn();
const mockNotify = jest.fn();
const onClose = jest.fn();

/** Тест сам решает, когда файл «пришёл»: иначе гонку не проверить. */
let mockDeliverResource: ((buffer: Buffer) => void) | null = null;

jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { setResource: mockSetResource };
		},
	},
}));

jest.mock("@core-ui/ContextServices/ResourceService/hooks/useGetResource", () => ({
	useGetResource: (callback: (buffer: Buffer) => void) => {
		mockDeliverResource = callback;
	},
}));

jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: mockNotify },
}));

// Настоящий моделер тянет bpmn-js: здесь важно только, что редактор доходит до монтирования.
jest.mock("@ext/markdown/elements/diagrams/diagrams/bpmn/BpmnModelerCanvas", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({
		onReady,
		onChange,
		xml,
	}: {
		onReady: (modeler: unknown) => void;
		onChange: () => void;
		xml: string;
	}) => {
		onReady({
			getDefinitions: () => ({ set: () => undefined }),
			saveXML: async () => ({ xml }),
		});
		const { createElement } = require("react");
		return createElement(
			"div",
			null,
			createElement("div", { "data-testid": "canvas" }, xml),
			createElement("button", { onClick: onChange }, "draw"),
		);
	},
}));

jest.mock("@ext/markdown/elements/diagrams/diagrams/bpmn/getBpmnDiagram", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: async () => '<svg width="100" height="50"></svg>',
}));

jest.mock("@ext/markdown/elements/diagrams/logic/getNaturalSize", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => ({ width: 100, height: 50 }),
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@core/FileProvider/Path/Path", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: class {
		nameWithExtension = "process.bpmn";
	},
}));

jest.mock("@components/UnsavedChangesModal", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => require("react").createElement("div", { "data-testid": "unsaved" }),
}));

jest.mock("@ext/markdown/elements/diagrams/component/DiagramError", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => require("react").createElement("div", { "data-testid": "diagram-error" }),
}));

jest.mock("@ui-kit/Button", () => ({
	Button: ({ children, ...props }: { children: ReactNode }) =>
		require("react").createElement("button", props, children),
}));

jest.mock("@ui-kit/GlassModal", () => ({
	GlassModal: ({ actions, onClose, children }: { actions: ReactNode; onClose: () => void; children: ReactNode }) => {
		const { createElement } = require("react");
		return createElement("div", null, actions, createElement("button", { onClick: onClose }, "close"), children);
	},
}));

import BpmnEditor from "@ext/markdown/elements/diagrams/diagrams/bpmn/BpmnEditor";

const editor = { commands: { updateAttributes: jest.fn() } };

const open = () => render(createElement(BpmnEditor, { editor: editor as never, src: "./process.bpmn", onClose }));

const arrive = async (xml = XML) => {
	mockDeliverResource?.(Buffer.from(xml));
	return screen.findByTestId("canvas");
};

beforeEach(() => {
	jest.clearAllMocks();
	mockDeliverResource = null;
});

describe("The editor does not lose what was drawn", () => {
	test("a file that has not arrived yet leaves the modeller unmounted", () => {
		open();

		expect(screen.queryByTestId("canvas")).toBeNull();
	});

	test("the modeller starts as soon as the file arrives", async () => {
		open();

		expect((await arrive()).textContent).toBe(XML);
	});

	test("a failed write is not a save: the editor says so", async () => {
		mockSetResource.mockResolvedValue(undefined);
		open();
		await arrive();
		fireEvent.click(screen.getByText("draw"));

		fireEvent.click(screen.getByText("save"));
		await waitFor(() => expect(mockNotify).toHaveBeenCalled());

		fireEvent.click(screen.getByText("close"));
		expect(screen.getByTestId("unsaved")).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
	});

	test("a written file keeps the editor open and lets it close without asking", async () => {
		mockSetResource.mockResolvedValue("./process.bpmn");
		open();
		await arrive();
		fireEvent.click(screen.getByText("draw"));

		fireEvent.click(screen.getByText("save"));
		await waitFor(() => expect(editor.commands.updateAttributes).toHaveBeenCalled());
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText("close"));
		expect(onClose).toHaveBeenCalled();
		expect(screen.queryByTestId("unsaved")).toBeNull();
		expect(mockNotify).not.toHaveBeenCalled();
	});

	test("closing with an unsaved change asks first", async () => {
		open();
		await arrive();
		fireEvent.click(screen.getByText("draw"));

		fireEvent.click(screen.getByText("close"));

		expect(screen.getByTestId("unsaved")).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
	});
});
