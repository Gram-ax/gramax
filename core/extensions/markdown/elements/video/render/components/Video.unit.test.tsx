import type HTMLComponents from "@ext/markdown/core/render/components/getComponents/HTMLComponents";
import makeHTMLVideo from "@ext/markdown/elements/video/render/components/HTMLVideo";
import Video from "@ext/markdown/elements/video/render/components/Video";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/article/Components/ArticleComponentResizer", () => ({
	ArticleComponentResizer: ({ children }: { children: ReactNode }) => <div data-testid="resizer">{children}</div>,
}));
jest.mock("@ext/markdown/elements/video/render/components/VideoComponent", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ className }: { className?: string }) => <div className={className} data-testid="video-component" />,
}));

const NODE_ATTRS = { width: null, height: null, staticSrc: null, cover: null, coverSrc: null };

const HTMLVideo = makeHTMLVideo({
	getApiArticleResource: (src: string) => `/api/resource?src=${src}`,
} as unknown as HTMLComponents);

describe("a catalog video outside the player", () => {
	test("print shows its file name and no link", () => {
		const { container } = render(<Video {...NODE_ATTRS} isPrint path="./clip.mp4" title="Demo" />);

		expect(container.textContent).toBe("editor.video.name: clip.mp4 — Demo");
		expect(container.querySelector("a")).toBeNull();
	});

	test("print keeps the link of a video on a hosting", () => {
		const { container } = render(<Video {...NODE_ATTRS} isPrint path="https://youtu.be/abc" title="Demo" />);

		expect(container.querySelector("a")?.getAttribute("href")).toBe("https://youtu.be/abc");
	});

	test("the portal's public HTML shows its file name and no player", () => {
		const { container } = render(<HTMLVideo path="./clip.mp4" title="Demo" />);

		expect(container.textContent).toBe("editor.video.name: clip.mp4Demo");
		expect(container.querySelector("video, a, img")).toBeNull();
	});

	test("print and the portal's public HTML put the cover before the file name", () => {
		const print = render(
			<Video {...NODE_ATTRS} cover="./clip.png" coverSrc="/clip.png" isPrint path="./clip.mp4" title="" />,
		);
		const html = render(<HTMLVideo cover="./clip.png" path="./clip.mp4" />);

		expect(print.container.querySelector('[data-component="image"] > img')?.getAttribute("src")).toBe("/clip.png");
		expect(html.container.querySelector("img")?.getAttribute("src")).toBe("/api/resource?src=./clip.png");
		expect(html.container.textContent).toBe("editor.video.name: clip.mp4");
	});
});

describe("video float in read mode", () => {
	test.each([
		{ float: "left" as const, expected: "left" },
		{ float: "right" as const, expected: "right" },
		{ float: "center" as const, expected: null },
		{ float: undefined, expected: null },
	])("sets data-float=$expected on [data-component=video] for float=$float", ({ float, expected }) => {
		const { container } = render(<Video {...NODE_ATTRS} float={float} path="./clip.mp4" title="Demo" />);

		expect(container.querySelector('[data-component="video"]')?.getAttribute("data-float")).toBe(expected);
	});

	test("does not set data-float on the inner wrapper when rendered inside the editor", () => {
		const { container } = render(<Video {...NODE_ATTRS} float="left" inEditor path="./clip.mp4" title="Demo" />);

		expect(container.querySelector('[data-component="video"]')?.getAttribute("data-float")).toBeNull();
	});

	test("keeps the read-mode caption inside the resizer right after the video component", () => {
		const { container } = render(<Video {...NODE_ATTRS} float="left" path="./clip.mp4" title="Demo" />);
		const resizer = container.querySelector('[data-testid="resizer"]');

		expect(resizer?.querySelector(".video-component + em")?.textContent).toBe("Demo");
	});
});
