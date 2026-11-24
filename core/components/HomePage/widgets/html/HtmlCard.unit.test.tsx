import type { HtmlWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { render, screen } from "@testing-library/react";
import HtmlCard from "./HtmlCard";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ext/markdown/elements/html/logic/useResolveHtmlOptions", () => ({
	useResolveHtmlOptions: () => ({ theme: "light" }),
}));

test("shows an unavailable placeholder when GES Cloud did not supply HTML", () => {
	const widget = {
		type: "widget",
		widget: "html",
		id: "12345678-1234-1234-1234-123456789abc",
		w: 2,
		h: 4,
		props: {},
	} as HtmlWidgetLayoutItem;
	const update = jest.fn();
	const { container } = render(<HtmlCard edit={{ update } as never} widget={widget} />);
	expect(screen.getByText("widget-html-unreadable")).toBeTruthy();
	expect(container.querySelector("iframe")).toBeNull();
	expect(update).not.toHaveBeenCalled();
});

test("keeps empty HTML distinct from unavailable HTML", () => {
	const widget = {
		type: "widget",
		widget: "html",
		id: "12345678-1234-1234-1234-123456789abc",
		w: 2,
		h: 4,
		props: { html: "" },
	} as HtmlWidgetLayoutItem;
	render(<HtmlCard widget={widget} />);
	expect(screen.getByText("widget-empty")).toBeTruthy();
	expect(screen.queryByText("widget-html-unreadable")).toBeNull();
});
