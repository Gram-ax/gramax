import { fireEvent, render, screen } from "@testing-library/react";
import { useResourceViewResolver } from "./useResourceViewResolver";

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isTauri: true }) }));
jest.mock("@ext/git/actions/Publish/components/OpenUnknownFile", () => ({
	OpenUnknownFile: ({ resourcePath }: { resourcePath: string }) => <button type="button">Open {resourcePath}</button>,
}));
jest.mock("@ext/markdown/elements/image/render/components/Image", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ src }: { src: string }) => <img alt={src} src={src} />,
}));

const Preview = ({
	name = "photo.heif",
	canOpenWorkingTree = true,
}: {
	name?: string;
	canOpenWorkingTree?: boolean;
}) => {
	const { element, oldElement } = useResourceViewResolver({
		type: "image",
		src: name,
		oldSrc: "old.heif",
		extension: "heif",
		parentPath: { path: "article.md", oldPath: "article.md" },
		filePath: { path: `docs/${name}`, oldPath: "docs/old.heif" },
		isDeleteOrAdded: false,
		canOpenWorkingTree,
	});
	return (
		<>
			{oldElement}
			{element}
		</>
	);
};

test("offers to open a failed working-tree preview while leaving its historical preview visible", () => {
	const { rerender } = render(<Preview />);
	const current = screen.getByRole("img", { name: "photo.heif" });
	const historical = screen.getByRole("img", { name: "old.heif" });
	expect(screen.queryByRole("button")).toBeNull();

	fireEvent.error(current);
	expect(screen.getByRole("button", { name: "Open docs/photo.heif" })).toBeTruthy();
	expect(screen.getByRole("img", { name: "old.heif" })).toBe(historical);

	fireEvent.load(current);
	expect(screen.queryByRole("button")).toBeNull();
	fireEvent.error(current);

	rerender(<Preview name="other.HEIF" />);
	expect(screen.queryByRole("button")).toBeNull();
	const next = screen.getByRole("img", { name: "other.HEIF" });
	fireEvent.error(next);
	expect(screen.getByRole("button", { name: "Open docs/other.HEIF" })).toBeTruthy();
});

test("a failed historical preview never opens the working-tree file", () => {
	render(<Preview canOpenWorkingTree={false} />);
	fireEvent.error(screen.getByRole("img", { name: "photo.heif" }));
	fireEvent.error(screen.getByRole("img", { name: "old.heif" }));
	expect(screen.queryByRole("button")).toBeNull();
});
