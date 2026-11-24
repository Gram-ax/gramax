import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { ChatInput } from "./ChatInput";

let mockEnvironment: string;

jest.mock("@core-ui/ContextServices/PlatformService", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag
	__esModule: true,
	default: {
		get value() {
			return mockEnvironment;
		},
		get isTauri() {
			return mockEnvironment === "tauri";
		},
		get isDocportal() {
			return mockEnvironment === "docportal";
		},
	},
}));

const renderChatInput = () =>
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(ChatInput, {
				attach: {
					attachFiles: jest.fn(),
					detachFile: jest.fn(),
					isAttaching: () => false,
					fileError: null,
					setFileError: jest.fn(),
				} as never,
				attachments: [],
				onSubmit: jest.fn(),
				selectedSkill: null,
				browserAllowed: false,
				onSkillChange: jest.fn(),
				onBrowserAllowedChange: jest.fn(),
				models: [],
				modelPickAvailable: false,
				onModelChange: jest.fn(),
			}),
		),
	);

describe("ChatInput browser toggle", () => {
	it.each(["docportal"])("is hidden in %s", (environment) => {
		mockEnvironment = environment;
		renderChatInput();
		expect(screen.queryByRole("button", { name: "Web search" })).toBeNull();
	});

	it.each(["web", "tauri"])("is shown in %s", (environment) => {
		mockEnvironment = environment;
		renderChatInput();
		expect(screen.getByRole("button", { name: "Web search" })).not.toBeNull();
	});
});
