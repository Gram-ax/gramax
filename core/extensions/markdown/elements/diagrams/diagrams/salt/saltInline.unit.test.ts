import saltInline from "./saltInline";

describe("HTML in a Salt cell", () => {
	describe("is closed inside the cell", () => {
		test.each([
			["<textarea>заметка", "<textarea>заметка</textarea>"],
			["<div><b>текст", "<div><b>текст</b></div>"],
			["<select><option>А<option>Б", "<select><option>А</option><option>Б</option></select>"],
			["<b>жирный до конца", "<b>жирный до конца</b>"],
			["<span><b>a</span> b", "<span><b>a</b></span> b"],
		])("%s", (cell, html) => {
			expect(saltInline(cell)).toBe(html);
		});

		test("a textarea keeps the markup after it as its text", () => {
			expect(saltInline("<textarea><b>не тег</b></textarea> после")).toBe(
				"<textarea>&lt;b&gt;не тег&lt;/b&gt;</textarea> после",
			);
		});

		test("a closing tag without an opening one is text", () => {
			expect(saltInline("a</div>b")).toBe("a&lt;/div&gt;b");
		});

		test("a link inside a link closes the first one", () => {
			expect(saltInline('<a href="#a">1<a href="#b">2</a>')).toBe('<a href="#a">1</a><a href="#b">2</a>');
		});

		test("only options stay inside a select", () => {
			expect(saltInline("<select><div>x</div><option>А</option></select>")).toBe(
				"<select>&lt;div&gt;x&lt;/div&gt;<option>А</option></select>",
			);
		});
	});

	describe("shows unknown tags as text", () => {
		test.each([
			["<script>alert(1)</script>", "&lt;script&gt;alert(1)&lt;/script&gt;"],
			["<style>*{}</style>", "&lt;style&gt;*{}&lt;/style&gt;"],
			['<iframe src="https://x">', '&lt;iframe src="https://x"&gt;'],
			["<svg onload=x()>", "&lt;svg onload=x()&gt;"],
			["a < b > c", "a &lt; b &gt; c"],
		])("%s", (cell, html) => {
			expect(saltInline(cell)).toBe(html);
		});
	});

	describe("drops executable links", () => {
		test.each([
			'<a href="javascript:x()">s</a>',
			'<a href="JaVaScRiPt:x()">s</a>',
			'<a href=" javascript:x()">s</a>',
			'<a href="&#106;avascript:x()">s</a>',
			'<a href="&#106avascript:x()">s</a>',
			'<a href="&#x6a;avascript:x()">s</a>',
			'<a href="&#0000106;avascript:x()">s</a>',
			'<a href="javascript&colon;x()">s</a>',
			'<a href="java&#9;script:x()">s</a>',
			'<a href="java&Tab;script:x()">s</a>',
			'<a href="vbscript:x()">s</a>',
			'<a href="data:text/html;base64,PHNjcmlwdD4=">s</a>',
		])("%s", (cell) => {
			expect(saltInline(cell)).toBe("<a>s</a>");
		});

		test.each(["https://gram.ax", "http://gram.ax", "mailto:a@b.c", "#раздел", "./статья"])("keeps %s", (href) => {
			expect(saltInline(`<a href="${href}">s</a>`)).toBe(`<a href="${href}">s</a>`);
		});
	});

	describe("keeps images only from https and data:image", () => {
		test.each([
			["https://gram.ax/a.png", true],
			["data:image/png;base64,AAAA", true],
			["http://gram.ax/a.png", false],
			["javascript:x()", false],
			["/a.png", false],
		])("%s", (src, kept) => {
			expect(saltInline(`<img src="${src}">`)).toBe(kept ? `<img src="${src}">` : "<img>");
		});
	});

	describe("filters style property by property", () => {
		test("plain colors and weights stay", () => {
			expect(saltInline('<span style="color:#a32d2d;font-weight:600">x</span>')).toBe(
				'<span style="color:#a32d2d;font-weight:600">x</span>',
			);
		});

		test.each([
			"background:u\\72l(https://x)",
			"background:url(https://x)",
			"position:fixed",
			"width:expression(alert(1))",
			"@import 'x'",
			"behavior:url(x.htc)",
			"background:image-set('x.png' 1x)",
		])("%s is cut, the rest stays", (declaration) => {
			expect(saltInline(`<span style="${declaration};color:red">x</span>`)).toBe(
				'<span style="color:red">x</span>',
			);
		});

		test("a style with nothing safe left disappears", () => {
			expect(saltInline('<span style="position:fixed;inset:0;z-index:99999">x</span>')).toBe("<span>x</span>");
		});
	});

	describe("keeps only the attributes of the rule", () => {
		test("event handlers are dropped", () => {
			expect(saltInline('<span onclick="x()" onmouseover=x()>x</span>')).toBe("<span>x</span>");
		});

		test("only theme classes stay", () => {
			expect(saltInline('<mark class="error fixed inset-0">x</mark>')).toBe('<mark class="error">x</mark>');
		});

		test("a quote inside a value is escaped and the tag stays whole", () => {
			expect(saltInline('<span title="a&quot;b">x</span>')).toBe('<span title="a&quot;b">x</span>');
		});

		test("boolean attributes are written by name", () => {
			expect(saltInline('<input type="checkbox" checked disabled>')).toBe(
				'<input type="checkbox" checked disabled>',
			);
		});

		test("progress keeps its numbers", () => {
			expect(saltInline('<progress value="3" max="5"></progress>')).toBe(
				'<progress value="3" max="5"></progress>',
			);
		});
	});

	describe("reads Creole", () => {
		test.each([
			["<color:red>Ошибка</color>", '<span class="salt-c-error">Ошибка</span>'],
			["<color:#a32d2d>свой</color>", '<span style="color:#a32d2d">свой</span>'],
			["<back:yellow>фон", '<span class="salt-b-warning">фон</span>'],
			["<size:16>крупно</size>", '<span style="font-size:16px">крупно</span>'],
			["<size:400>огромно", '<span style="font-size:48px">огромно</span>'],
			["**жирный** и //курсив//", "<b>жирный</b> и <i>курсив</i>"],
			['__подчеркнутый__ ""моно""', "<u>подчеркнутый</u> <code>моно</code>"],
			["<&pencil> правка", '<span class="salt-icon">✎</span> правка'],
			["<&no-such-icon>", '<span class="salt-icon">•</span>'],
			["<img:https://gram.ax/a.png>", '<img src="https://gram.ax/a.png" alt="">'],
			["<img:javascript:x()>", "&lt;img:javascript:x()&gt;"],
		])("%s", (cell, html) => {
			expect(saltInline(cell)).toBe(html);
		});

		test("a URL scheme does not open italics", () => {
			expect(saltInline("см. https://gram.ax")).toBe("см. https://gram.ax");
		});
	});
	describe("keeps the page around the mockup intact", () => {
		test.each([
			["<li>x", "&lt;li&gt;x"],
			["<b><li>x", "<b>&lt;li&gt;x</b>"],
			["<ul><li>a<div><li>b", "<ul><li>a<div></div></li><li>b</li></ul>"],
			["<select><b>жирный</b><option>а", "<select>&lt;b&gt;жирный&lt;/b&gt;<option>а</option></select>"],
			["<option>а</option>", "&lt;option&gt;а&lt;/option&gt;"],
		])("%s", (cell, html) => {
			expect(saltInline(cell)).toBe(html);
		});

		test.each([
			"<li>x",
			"<b><li>x",
			"<p><li>x",
			"<li><div><li>x",
			"<ul><li><div><li>x",
			"<textarea>x",
			"<select><div>",
		])("%s inside a list item of the article leaves the rest of the page where it was", (cell) => {
			const page = new DOMParser().parseFromString(
				`<div id="root"><ul><li><div class="salt-cell">${saltInline(cell)}</div></li></ul><p id="after">после</p></div><script id="client"></script>`,
				"text/html",
			);
			expect(page.getElementById("after").parentElement.id).toBe("root");
			expect(page.getElementById("client").parentElement).toBe(page.body);
		});

		test("a textarea ends at its closing tag even after letters that grow in lower case", () => {
			expect(saltInline("<textarea>İİİ</textarea>abc")).toBe("<textarea>İİİ</textarea>abc");
		});

		test("markup nested deeper than 32 stays text", () => {
			const html = saltInline("<b>".repeat(40));
			expect(html.match(/<b>/g)).toHaveLength(32);
			expect(html).toContain("&lt;b&gt;");
		});
	});

	describe("keeps inputs from loading or sending anything", () => {
		test.each(["image", "file", "submit", "hidden"])("type=%s is dropped", (type) => {
			expect(saltInline(`<input type="${type}" src="https://gram.ax/a.png">`)).toBe("<input>");
		});

		test("a long data: image still draws", () => {
			const src = `data:image/png;base64,${"A".repeat(2000)}`;
			expect(saltInline(`<img src="${src}">`)).toBe(`<img src="${src}">`);
			expect(saltInline(`<img:${src}>`)).toBe(`<img src="${src}" alt="">`);
		});
	});
});
