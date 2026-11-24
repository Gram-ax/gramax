// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { renderHook } from "@testing-library/react";
import { usePropsEditorTabs } from "./usePropsEditorTabs";

jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));

describe("usePropsEditorTabs", () => {
	test("opens on the general tab by default", () => {
		expect(renderHook(() => usePropsEditorTabs(true)).result.current.activeTab).toBe("general");
	});

	test("opens on the quiz tab when asked", () => {
		expect(renderHook(() => usePropsEditorTabs(true, "quiz")).result.current.activeTab).toBe("quiz");
	});

	test("falls back to the general tab when the quiz tab is hidden", () => {
		expect(renderHook(() => usePropsEditorTabs(false, "quiz")).result.current.activeTab).toBe("general");
	});
});
