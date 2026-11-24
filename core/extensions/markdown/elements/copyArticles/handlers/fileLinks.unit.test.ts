import { addFileLinks } from "@ext/markdown/elements/copyArticles/handlers/fileLinks";

const copiedHtml = (inner: string) => {
	const root = document.createElement("div");
	root.innerHTML = inner;
	addFileLinks(root, "/Users/me/Gramax", "docs/guide/setup.md");
	return root;
};

describe("HTML copied for other apps", () => {
	test("shows a picture or a diagram through a file address next to the Gramax tag", () => {
		const root = copiedHtml('<image-react-component src="./my pic.png" alt="Scheme"></image-react-component>');

		const img = root.querySelector("image-react-component > img");
		expect(img.getAttribute("src")).toBe("file:///Users/me/Gramax/docs/guide/my%20pic.png");
		expect(img.getAttribute("alt")).toBe("Scheme");
	});

	test("links an attachment to its file", () => {
		const root = copiedHtml('<gr-file resourcepath="../shared/report.pdf">report</gr-file>');

		const link = root.querySelector("gr-file > a");
		expect(link.getAttribute("href")).toBe("file:///Users/me/Gramax/docs/shared/report.pdf");
		expect(link.textContent).toBe("report");
	});

	test("leaves web addresses alone", () => {
		const root = copiedHtml(
			'<image-react-component src="https://example.com/x.png"></image-react-component><image-react-component src="//cdn.example.com/y.png"></image-react-component>',
		);

		expect(root.querySelectorAll("img")).toHaveLength(0);
	});

	test("adds a picture only for what another app can show as one", () => {
		const root = copiedHtml('<openapi-component src="./api.yaml"></openapi-component>');

		expect(root.querySelectorAll("img")).toHaveLength(0);
	});

	test("encodes every part of the address, # and ? included", () => {
		const root = copiedHtml('<image-react-component src="./a#1?.png"></image-react-component>');

		expect(root.querySelector("img").getAttribute("src")).toBe("file:///Users/me/Gramax/docs/guide/a%231%3F.png");
	});

	test("makes a Windows path a file address", () => {
		const root = document.createElement("div");
		root.innerHTML = '<image-react-component src="./pic.png"></image-react-component>';
		addFileLinks(root, "C:\\Users\\me\\Gramax", "docs/setup.md");

		expect(root.querySelector("img").getAttribute("src")).toBe("file:///C:/Users/me/Gramax/docs/pic.png");
	});
});
