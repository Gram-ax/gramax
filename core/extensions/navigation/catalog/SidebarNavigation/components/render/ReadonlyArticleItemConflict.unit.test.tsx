import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { render, screen } from "@testing-library/react";
import { SidebarProvider } from "@ui-kit/Sidebar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { MouseEventHandler, ReactNode } from "react";
import { ReadonlyArticleItem } from "./ReadonlyArticleItem";

jest.mock("@components/Atoms/Link", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: ({ children, onClick }: { children: ReactNode; onClick?: MouseEventHandler }) => (
		<a href="/catalog/article" onClick={onClick}>
			{children}
		</a>
	),
}));

jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: {
		hasConflictByPath: () => true,
		getStatusByPath: () => undefined,
	},
}));

jest.mock("@ext/navigation/catalog/SidebarNavigation/components/Helpers/NavigationTreeItemActions", () => ({
	NavigationTreeItemActions: () => null,
}));

const article = {
	external: null,
	pathname: "/catalog/article",
	ref: { path: "catalog/article.md" },
	title: "Conflicted article",
} as ItemLink;

test("places the conflict warning beside the article title", () => {
	render(
		<TooltipProvider>
			<SidebarProvider>
				<ReadonlyArticleItem data={article} isNested={false} isSelected={false} level={1} onClick={jest.fn()} />
			</SidebarProvider>
		</TooltipProvider>,
	);

	const title = screen.getByText("Conflicted article").parentElement;
	expect(title?.querySelector('[aria-label="Article has unresolved conflicts"]')).not.toBeNull();
});
