import type PageDataContext from "@core/Context/PageDataContext";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useRequiredForViewer } from "./useRequiredForViewer";

const requiredFor = (isGuest: boolean, required: boolean | undefined, type: QuestionType) => {
	const pageData = { user: { info: null, isGuest } } as PageDataContext;
	const wrapper = ({ children }: { children: ReactNode }) => (
		<PageDataContextContext.Provider value={pageData}>{children}</PageDataContextContext.Provider>
	);
	return renderHook(() => useRequiredForViewer(required, type), { wrapper }).result.current;
};

describe("useRequiredForViewer", () => {
	test("a guest does not see the employee question as required", () => {
		expect(requiredFor(true, true, "user")).toBe(false);
	});

	test("a guest still sees other required questions", () => {
		expect(requiredFor(true, true, "one")).toBe(true);
	});

	test("a signed-in reader sees the employee question as required", () => {
		expect(requiredFor(false, true, "user")).toBe(true);
	});

	test("an optional question stays optional", () => {
		expect(requiredFor(false, undefined, "one")).toBe(false);
	});
});
