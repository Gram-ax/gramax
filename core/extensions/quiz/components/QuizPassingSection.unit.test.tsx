import {
	createPropsEditorFormSchema,
	type PropsEditorFormValues,
} from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import type { QuizSettings } from "@ext/quiz/models/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Form } from "@ui-kit/Form";
import { useForm } from "react-hook-form";
import { QuizPassingSection } from "./QuizPassingSection";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/stores/EditorStore", () => ({
	getEditorStore: () => ({ editor: { getJSON: () => ({ type: "doc", content: [] }) } }),
}));

const renderSettings = (quiz?: QuizSettings | null) => {
	const saved: PropsEditorFormValues[] = [];
	const Harness = () => {
		const form = useForm<PropsEditorFormValues>({
			defaultValues: { title: "Quiz", fileName: "quiz", quiz: quiz as QuizSettings },
			resolver: zodResolver(
				createPropsEditorFormSchema({ current: [] }, { current: [] }, { current: new Set() }),
			),
			mode: "onChange",
		});
		return (
			<Form {...form}>
				<form
					noValidate
					onSubmit={form.handleSubmit((value) => {
						saved.push(value);
					})}
				>
					<QuizPassingSection form={form} />
					<button type="submit">save</button>
				</form>
			</Form>
		);
	};
	render(<Harness />);
	return saved;
};

const change = (name: string, value: string) =>
	fireEvent.change(screen.getByRole("spinbutton", { name }), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "save" }));

describe("quiz passing limits", () => {
	beforeAll(() => {
		window.scrollTo = jest.fn();
	});
	test("converts numeric input to settings and leaves cleared fields unrestricted", async () => {
		const saved = renderSettings({ canRetake: true });
		change("quiz.settings.time-limit.title", "20");
		change("quiz.settings.max-attempts.title", "3");
		save();
		await waitFor(() => expect(saved[0].quiz).toEqual({ canRetake: true, timeLimit: 20, maxAttempts: 3 }));
		change("quiz.settings.time-limit.title", "");
		change("quiz.settings.max-attempts.title", "");
		save();
		await waitFor(() => expect(saved[1].quiz).toEqual({ canRetake: true }));
	});

	test("clears the attempt limit when retaking is disabled and does not restore it", async () => {
		const initial = { canRetake: true, maxAttempts: 3 };
		const saved = renderSettings(initial);
		fireEvent.click(screen.getByRole("switch", { name: /quiz.settings.retake.title/ }));
		expect(screen.queryByRole("spinbutton", { name: "quiz.settings.max-attempts.title" })).toBeNull();
		fireEvent.click(screen.getByRole("switch", { name: /quiz.settings.retake.title/ }));
		expect(
			(screen.getByRole("spinbutton", { name: "quiz.settings.max-attempts.title" }) as HTMLInputElement).value,
		).toBe("");
		save();
		await waitFor(() => expect(saved[0].quiz).toEqual({ canRetake: true }));
	});

	test("clears the time limit when switching to survey and does not restore it", async () => {
		const initial = { canRetake: true, timeLimit: 20, maxAttempts: 3 };
		const saved = renderSettings(initial);
		fireEvent.click(screen.getByRole("radio", { name: /quiz.settings.mode.survey/ }));
		expect(screen.queryByRole("spinbutton", { name: "quiz.settings.time-limit.title" })).toBeNull();
		save();
		await waitFor(() => expect(saved[0].quiz).toEqual({ mode: "survey", canRetake: true, maxAttempts: 3 }));
		fireEvent.click(screen.getByRole("radio", { name: /quiz.settings.mode.test/ }));
		expect(
			(screen.getByRole("spinbutton", { name: "quiz.settings.time-limit.title" }) as HTMLInputElement).value,
		).toBe("");
	});

	test("discarding an invalid attempt limit also clears its validation error", async () => {
		const saved = renderSettings({ canRetake: true });
		change("quiz.settings.max-attempts.title", "1");
		save();
		await waitFor(() =>
			expect(
				screen
					.getByRole("spinbutton", { name: "quiz.settings.max-attempts.title" })
					.getAttribute("aria-invalid"),
			).toBe("true"),
		);
		fireEvent.click(screen.getByRole("switch", { name: /quiz.settings.retake.title/ }));
		save();
		await waitFor(() => expect(saved).toHaveLength(1));
		expect(saved[0].quiz).toBeUndefined();
	});

	test("discarding an invalid time limit clears its error and does not restore it", async () => {
		const saved = renderSettings({ canRetake: true, maxAttempts: 2 });
		change("quiz.settings.time-limit.title", "0");
		save();
		await waitFor(() =>
			expect(
				screen.getByRole("spinbutton", { name: "quiz.settings.time-limit.title" }).getAttribute("aria-invalid"),
			).toBe("true"),
		);
		fireEvent.click(screen.getByRole("radio", { name: /quiz.settings.mode.survey/ }));
		save();
		await waitFor(() => expect(saved).toHaveLength(1));
		expect(saved[0].quiz).toEqual({ mode: "survey", canRetake: true, maxAttempts: 2 });
		fireEvent.click(screen.getByRole("radio", { name: /quiz.settings.mode.test/ }));
		expect(
			(screen.getByRole("spinbutton", { name: "quiz.settings.time-limit.title" }) as HTMLInputElement).value,
		).toBe("");
	});

	test("allows saving a test without a time limit when quiz starts as null or after clearing an existing limit", async () => {
		const savedFromNull = renderSettings(null);
		save();
		await waitFor(() => expect(savedFromNull).toHaveLength(1));
		expect(savedFromNull[0].quiz).toBeUndefined();
	});

	test("allows saving after clearing an initial time limit", async () => {
		const saved = renderSettings({ showAnswers: true, timeLimit: 20 });
		change("quiz.settings.time-limit.title", "");
		save();
		await waitFor(() => expect(saved[0].quiz).toEqual({ showAnswers: true }));
	});

	test.each([
		["quiz.settings.time-limit.title", "0"],
		["quiz.settings.time-limit.title", "1.5"],
		["quiz.settings.max-attempts.title", "1"],
		["quiz.settings.max-attempts.title", "2.5"],
	])("shows a validation error and blocks saving %s = %s", async (name, value) => {
		const saved = renderSettings({ canRetake: true });
		change(name, value);
		save();
		await waitFor(() => expect(screen.getByRole("spinbutton", { name }).getAttribute("aria-invalid")).toBe("true"));
		expect(saved).toEqual([]);
		change(name, "");
		await act(async () => save());
		await waitFor(() => expect(saved[0].quiz).toEqual({ canRetake: true }));
	});
});
