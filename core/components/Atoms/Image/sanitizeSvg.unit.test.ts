import { parseAndSanitizeSvg, sanitizeSvgMarkup } from "@components/Atoms/Image/sanitizeSvg";

describe("sanitizeSvg", () => {
	it("preserves filters, styles, markers, foreignObject labels, and raster data images while stripping content attr", () => {
		const raw = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1260px" height="600px" viewBox="0 0 1260 600" content="&lt;mxfile/&gt;">
			<defs>
				<style type="text/css">text { font-family: sans-serif; }</style>
				<filter id="card-shadow"><feDropShadow dx="0" dy="1" stdDeviation="2"/></filter>
			</defs>
			<g filter="url(#card-shadow)">
				<rect x="0" y="0" width="200" height="100"/>
				<text x="10" y="20">OLV (34%)</text>
				<foreignObject width="100" height="40"><div xmlns="http://www.w3.org/1999/xhtml">Label</div></foreignObject>
				<image xlink:href="data:image/png;base64,iVBORw0KGgo=" width="10" height="10"/>
			</g>
		</svg>`;

		const svg = parseAndSanitizeSvg(raw);
		expect(svg).not.toBeNull();
		expect(svg?.hasAttribute("content")).toBe(false);
		expect(svg?.getAttribute("aria-hidden")).toBe("true");
		expect(svg?.getAttribute("viewBox")).toBe("0 0 1260 600");
		expect(svg?.querySelector("filter#card-shadow feDropShadow")).not.toBeNull();
		expect(svg?.querySelector("style")?.textContent).toContain("font-family: sans-serif");
		expect(svg?.querySelector("foreignObject div")?.textContent).toBe("Label");
		expect(svg?.querySelector("image")?.getAttribute("xlink:href")).toBe("data:image/png;base64,iVBORw0KGgo=");
	});

	it("strips scripts, event handlers, unsafe URIs, external use refs, animated handlers, and CSS @import", () => {
		const raw = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="50" onload="alert(1)">
			<style>@import url("https://evil.example/a.css"); text { fill: #000; }</style>
			<script>alert(1)</script>
			<iframe src="https://evil.example"/>
			<a href="javascript:alert(1)" onclick="alert(2)"><text>bad</text></a>
			<image xlink:href="data:image/svg+xml;base64,PHN2Zy8+"/>
			<use href="https://evil.example/sprite.svg#x"/>
			<use href="#local-shape"/>
			<set attributeName="onmouseover" to="alert(1)"/>
			<rect id="local-shape" width="10" height="10" onmouseover="alert(3)"/>
		</svg>`;

		const svg = parseAndSanitizeSvg(raw);
		expect(svg).not.toBeNull();
		expect(svg?.hasAttribute("onload")).toBe(false);
		expect(svg?.querySelector("script")).toBeNull();
		expect(svg?.querySelector("iframe")).toBeNull();
		expect(svg?.querySelector("set")).toBeNull();
		expect(svg?.querySelector("a")?.hasAttribute("href")).toBe(false);
		expect(svg?.querySelector("a")?.hasAttribute("onclick")).toBe(false);
		expect(svg?.querySelector("image")?.hasAttribute("xlink:href")).toBe(false);
		expect(svg?.querySelector("rect")?.hasAttribute("onmouseover")).toBe(false);
		expect(svg?.querySelector("style")?.textContent).not.toContain("@import");
		expect(svg?.querySelector("style")?.textContent).toContain("fill: #000");

		const uses = Array.from(svg?.querySelectorAll("use") ?? []);
		expect(uses[0]?.hasAttribute("href")).toBe(false);
		expect(uses[1]?.getAttribute("href")).toBe("#local-shape");
	});

	it("strips unsafe URIs and animated hrefs declared with non-default XLink prefixes", () => {
		const raw = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/1999/xlink" width="100" height="50">
			<a x:href="javascript:alert(1)"><text>bad</text></a>
			<use x:href="https://evil.example/sprite.svg#x"/>
			<use x:href="#safe-local"/>
			<set attributeName="x:href" to="javascript:alert(1)"/>
			<rect id="safe-local" width="10" height="10"/>
		</svg>`;

		const svg = parseAndSanitizeSvg(raw);
		expect(svg).not.toBeNull();
		expect(svg?.querySelector("a")?.hasAttributeNS("http://www.w3.org/1999/xlink", "href")).toBe(false);
		expect(svg?.querySelector("set")).toBeNull();

		const uses = Array.from(svg?.querySelectorAll("use") ?? []);
		expect(uses[0]?.hasAttributeNS("http://www.w3.org/1999/xlink", "href")).toBe(false);
		expect(uses[1]?.getAttributeNS("http://www.w3.org/1999/xlink", "href")).toBe("#safe-local");
	});

	it("synthesizes viewBox from numeric width and height when viewBox is missing", () => {
		const svg = parseAndSanitizeSvg(
			'<svg xmlns="http://www.w3.org/2000/svg" width="120px" height="60px"><rect/></svg>',
		);
		expect(svg?.getAttribute("viewBox")).toBe("0 0 120 60");

		const pctSvg = parseAndSanitizeSvg(
			'<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><rect/></svg>',
		);
		expect(pctSvg?.hasAttribute("viewBox")).toBe(false);
	});

	it("returns null for invalid XML or non-SVG roots", () => {
		expect(sanitizeSvgMarkup("")).toBeNull();
		expect(sanitizeSvgMarkup("<html><body>hi</body></html>")).toBeNull();
		expect(sanitizeSvgMarkup("<svg><unclosed>")).toBeNull();
	});
});
