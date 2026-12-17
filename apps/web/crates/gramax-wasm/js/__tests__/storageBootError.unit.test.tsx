import BootErrorPage from "@ext/errorHandlers/client/components/BootErrorPage";
import BootError from "@ext/errorHandlers/logic/BootError";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { storageRefusalReport } from "../boot";

// The page in Russian, whatever language the test machine has.
jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		...actual,
		default: (key: string, values?: Record<string, string>) => actual.default(key, values ?? "ru", "ru"),
	};
});

const SAFARI_MAC =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Safari/605.1.15";
const FIREFOX_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:149.0) Gecko/20100101 Firefox/149.0";

const domError = (name: string, message: string) => Object.assign(new Error(message), { name });

// What `getDirectory()` throws in a private window, as measured in the real browsers.
const SAFARI_REFUSAL = domError(
	"UnknownError",
	"The operation failed for an unknown transient reason (e.g. out of memory).",
);
const FIREFOX_REFUSAL = domError("SecurityError", "Security error when calling GetDirectory");

const renderRefusal = (refusal: Error, userAgent: string) =>
	render(
		<TooltipProvider>
			<BootErrorPage
				error={
					new BootError({
						...storageRefusalReport(refusal),
						attempt: 1,
						userAgent,
						hardwareConcurrency: 8,
					})
				}
			/>
		</TooltipProvider>,
	);

const pageText = () => document.body.textContent ?? "";

describe("a storage failure at boot", () => {
	test.each([
		["Safari", SAFARI_REFUSAL, SAFARI_MAC],
		["Firefox", FIREFOX_REFUSAL, FIREFOX_MAC],
	])("%s can suggest a regular window without claiming this one is private", (_, error, userAgent) => {
		renderRefusal(error, userAgent);

		expect(screen.getByText("Gramax не получил доступ к хранилищу браузера")).toBeTruthy();
		expect(pageText()).toContain(`Если вы в приватном окне, откройте ${window.location.host} в обычном окне.`);
		expect(pageText()).toContain("проверьте настройки хранения данных сайта");
		expect(pageText()).not.toContain("Gramax не работает в приватном окне");
	});
});
