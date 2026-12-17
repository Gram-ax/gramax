import { LinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/LinkMenu";
import { render, screen } from "@testing-library/react";
import type { Mark } from "@tiptap/pm/model";
import { useState } from "react";

const mockGetLinkItemByPath = jest.fn();

jest.mock("@core-ui/hooks/useApi", () => ({
	useApi: () => ({ call: mockGetLinkItemByPath }),
}));

jest.mock("./ViewLinkMenu", () => ({
	ViewLinkMenu: ({ href, itemName }: { href: string; itemName: string }) => <a href={href}>{itemName}</a>,
}));

jest.mock("./EditLinkMenu/EditLinkMenu", () => ({
	EditLinkMenu: () => <input aria-label="Choose an article" />,
}));

const Menu = ({ href }: { href: string }) => {
	const [mode, setMode] = useState<"view" | "edit">("view");
	const mark = { attrs: { href, hash: "" } } as unknown as Mark;
	return <LinkMenu mark={mark} mode={mode} onUpdate={jest.fn()} setMode={setMode} />;
};

describe("fragment-only link menu", () => {
	beforeEach(() => mockGetLinkItemByPath.mockReset());

	test.each(["#target-heading", "#%D1%80%D0%B0%D0%B7%D0%B4%D0%B5%D0%BB"])(
		"offers heading navigation for %s without looking up an article",
		async (href) => {
			render(<Menu href={href} />);

			const link = await screen.findByRole("link", { name: decodeURIComponent(href) });
			expect(link.getAttribute("href")).toBe(href);
			expect(screen.queryByRole("textbox", { name: "Choose an article" })).toBeNull();
			expect(mockGetLinkItemByPath).not.toHaveBeenCalled();
		},
	);
});
