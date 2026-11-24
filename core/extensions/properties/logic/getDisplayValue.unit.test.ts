import DateUtils from "@core-ui/utils/dateUtils";
import { PropertyTypes } from "@ext/properties/models";
import getDisplayValue from "./getDisplayValue";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ext/settings/logic/cachedSettingsStore", () => ({ getCachedSetting: () => "en" }));
jest.mock("@ext/markdown/core/render/components/getComponents/getComponents", () => jest.fn());
jest.mock("@ext/markdown/core/render/components/Renderer", () => jest.fn());
jest.mock("@ext/properties/components/Helpers/CustomInputRenderer", () => ({ getInputComponent: () => true }));

describe("getDisplayValue", () => {
	it.each([{ value: "2026-11-12T12:00:00.000Z" }, { value: ["2026-11-12T12:00:00.000Z"] }])(
		"formats the complete date from $value",
		({ value }) => {
			expect(getDisplayValue(PropertyTypes.date, value)).toBe(DateUtils.formatDate("2026-11-12T12:00:00.000Z"));
		},
	);

	it.each([{ value: "" }, { value: [] }])("keeps an empty date empty", ({ value }) => {
		expect(getDisplayValue(PropertyTypes.date, value)).toBe("");
	});
});
