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

	test.each([true, false])("opens the notifications shortcut only when available (%s)", (available) => {
		const { result } = renderHook(() => usePropsEditorTabs(false, "notifications", available));
		expect(result.current.activeTab).toBe(available ? "notifications" : "general");
		expect(result.current.items.some((tab) => tab.key === "notifications")).toBe(available);
	});

	test.each([true, false])("exposes the subscribers tab only for a manager (%s)", (canManage) => {
		const { result } = renderHook(() => usePropsEditorTabs(false, "notificationSubscribers", true, canManage));
		expect(result.current.activeTab).toBe(canManage ? "notificationSubscribers" : "notifications");
		expect(result.current.items.some((tab) => tab.key === "notificationSubscribers")).toBe(canManage);
	});

	test("shows only notification tabs and opens on notifications when editing item props is not allowed", () => {
		const { result } = renderHook(() => usePropsEditorTabs(true, undefined, true, true, false));
		expect(result.current.activeTab).toBe("notifications");
		expect(result.current.items.some((tab) => tab.key === "general")).toBe(false);
		expect(result.current.items.some((tab) => tab.key === "quiz")).toBe(false);
		expect(result.current.items.some((tab) => tab.key === "aliases")).toBe(false);
		expect(result.current.items.some((tab) => tab.key === "notifications")).toBe(true);
		expect(result.current.items.some((tab) => tab.key === "notificationSubscribers")).toBe(true);
	});
});
