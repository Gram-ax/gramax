import {
	AdminNavigationProvider,
	useAdminNavigation,
} from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { Page } from "@ext/enterprise/types/Page";
import { act, renderHook } from "@testing-library/react";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { useQuizView } from "./useQuizView";

const OpenQuizPage = ({ tests, children }: { tests?: string[]; children: ReactNode }) => {
	const { navigate } = useAdminNavigation();
	const [ready, setReady] = useState(false);
	useLayoutEffect(() => {
		navigate(Page.QUIZ, tests ? { tests } : undefined);
		setReady(true);
	}, [navigate, tests]);
	return ready ? children : null;
};

const renderQuizView = (tests?: string[]) =>
	renderHook(() => useQuizView(), {
		wrapper: ({ children }) => (
			<AdminNavigationProvider>
				<OpenQuizPage tests={tests}>{children}</OpenQuizPage>
			</AdminNavigationProvider>
		),
	});

describe("useQuizView", () => {
	it("starts on the forms tab", () => {
		expect(renderQuizView().result.current.view).toEqual({ tab: "forms" });
	});

	it("starts on the answers tab when the mail link passes tests", () => {
		expect(renderQuizView(["Охрана труда"]).result.current.view).toEqual({ tab: "answers" });
	});

	it("starts on the forms tab when the link passes an empty test list", () => {
		expect(renderQuizView([]).result.current.view).toEqual({ tab: "forms" });
	});

	it("switches tabs", () => {
		const { result } = renderQuizView();
		act(() => result.current.setTab("answers"));
		expect(result.current.view).toEqual({ tab: "answers" });
		act(() => result.current.setTab("forms"));
		expect(result.current.view).toEqual({ tab: "forms" });
	});

	it("opens a form without a version and with one", () => {
		const { result } = renderQuizView();
		act(() => result.current.openForm(7, "Опрос"));
		expect(result.current.view).toEqual({ tab: "form", articleId: 7, version: null, title: "Опрос" });
		act(() => result.current.openForm(7, "Опрос", "abc"));
		expect(result.current.view).toEqual({ tab: "form", articleId: 7, version: "abc", title: "Опрос" });
	});

	it("goes back to the forms tab, also from a mail-link start", () => {
		const { result } = renderQuizView(["Охрана труда"]);
		act(() => result.current.openForm(7, "Опрос"));
		act(() => result.current.back());
		expect(result.current.view).toEqual({ tab: "forms" });
	});
});
