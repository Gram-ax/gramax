import t from "@ext/localization/locale/translate";
import type { ContentWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { render, screen } from "@testing-library/react";
import ContentCard from "./ContentCard";

const unreadable: ContentWidgetLayoutItem = {
	type: "widget",
	widget: "content",
	id: "12345678-1234-1234-1234-123456789abc",
	w: 2,
	h: 4,
	props: {},
};

test("a block whose markdown could not be read says so and offers no editor that would overwrite it", () => {
	const update = jest.fn();
	render(<ContentCard edit={{ update } as never} widget={unreadable} />);
	expect(screen.getByText(t("widget-content-unreadable"))).toBeTruthy();
	expect(screen.queryByRole("textbox")).toBeNull();
	expect(update).not.toHaveBeenCalled();
});
