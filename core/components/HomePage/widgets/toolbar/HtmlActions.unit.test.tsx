import { fireEvent, render, screen } from "@testing-library/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import HtmlActions from "./HtmlActions";

// jest.setup stubs the kit's dialog, and the editor opens in the glass window built on it.
jest.unmock("ics-ui-kit/components/dialog");

jest.mock("@components/Atoms/FileInput/FileInput", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
		require("react").createElement("textarea", {
			"aria-label": "code",
			value,
			onChange: (event: { target: { value: string } }) => onChange(event.target.value),
		}),
}));

const renderActions = (html: string | undefined) => {
	const update = jest.fn();
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(GlassToolbar, null, createElement(HtmlActions, { html, update })),
		),
	);
	return update;
};

const openEditor = async (html: string) => {
	const update = renderActions(html);
	fireEvent.click(screen.getByRole("button", { name: "Edit" }));
	await screen.findByLabelText("code");
	return update;
};

const saveCode = (code: string) => {
	fireEvent.change(screen.getByLabelText("code"), { target: { value: code } });
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
};

describe("HtmlActions", () => {
	test.each([
		"",
		"https://www.youtube.com/watch?v=abc123",
		"<p>Hello</p>",
		'<iframe src="https://www.youtube.com/embed/abc123"></iframe>',
		'<iframe src="https://example.com/embed?a=1&amp;b=2"></iframe>',
		'<iframe src="javascript:alert(1)"></iframe>',
	])("has no original link for %s", (html) => {
		renderActions(html);
		expect(screen.queryByRole("link", { name: "Go to original" })).toBeNull();
	});

	// the window loads lazily; a cold import outlasts the default wait of `findBy`
	beforeAll(() => import("@ext/markdown/elements/html/edit/components/HTMLEditButton"));

	test("the code saved in the window becomes the widget's html", async () => {
		const update = await openEditor("");

		saveCode('<iframe src="https://example.com"></iframe>');

		expect(update).toHaveBeenCalledWith({ html: '<iframe src="https://example.com"></iframe>' });
		expect(screen.queryByLabelText("code")).toBeNull();
	});

	test("html that GES Cloud could not read is not opened for editing", async () => {
		const update = renderActions(undefined);
		const button = screen.getByRole("button", { name: "Edit" });

		fireEvent.click(button);

		expect(button.getAttribute("aria-disabled")).toBe("true");
		await expect(screen.findByLabelText("code", undefined, { timeout: 200 })).rejects.toThrow();
		expect(update).not.toHaveBeenCalled();
	});

	test("code the widget cannot show stays in the window with the reason", async () => {
		const update = await openEditor("");

		saveCode('<iframe src="https://a.ru"></iframe><iframe src="https://b.ru"></iframe>');

		expect(update).not.toHaveBeenCalled();
		expect(screen.getByRole("alert").textContent).toBe("Embed one iframe with an HTTPS address");
	});
});
