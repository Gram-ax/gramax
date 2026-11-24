import savesPdfToFile from "../savesPdfToFile";

// What each desktop webview reports: WKWebView, WebView2 and WebKitGTK.
const macOs = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const windows =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";
const linux = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)";

describe("Which desktop saves the PDF to a file without the print dialog", () => {
	test("macOS saves to a file", () => {
		expect(savesPdfToFile(macOs)).toBe(true);
	});

	test("Windows saves to a file", () => {
		expect(savesPdfToFile(windows)).toBe(true);
	});

	test("Linux keeps the print dialog", () => {
		expect(savesPdfToFile(linux)).toBe(false);
	});
});
