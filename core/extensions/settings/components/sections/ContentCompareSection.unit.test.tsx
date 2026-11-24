import { AppSettings } from "@ext/settings/levels/app-settings";
import { extractDefaults } from "@ext/settings/logic/schemaUtils";
import { render, waitFor } from "@testing-library/react";
import { Form } from "@ui-kit/Form";
import { act } from "react";
import { FormProvider, type UseFormReturn, useForm } from "react-hook-form";
import type { AppSettingsFormData } from "../../logic/formSchema";
import { ContentCompareSection } from "./ContentCompareSection";

jest.mock("zustand", () => ({
	...jest.requireActual("zustand"),
	useStore: (store: { getState: () => unknown }, selector: (state: unknown) => unknown) => selector(store.getState()),
}));

jest.mock("@ext/settings/logic/cachedSettingsStore", () => {
	const values = { general: { language: "ru", theme: "dark" } };
	const state = { values, appValues: values };
	return {
		cachedSettingsStore: { getState: () => state },
		getCachedSetting: (key: string) => (key === "general.language" ? "ru" : undefined),
	};
});

let formRef: UseFormReturn<AppSettingsFormData> | null = null;

const Harness = () => {
	const form = useForm<AppSettingsFormData>({
		defaultValues: extractDefaults(AppSettings) as unknown as AppSettingsFormData,
	});
	formRef = form;
	// ui-kit `FormField` reads both the react-hook-form and the ui-kit form context.
	return (
		<FormProvider {...form}>
			<Form {...form}>
				<ContentCompareSection form={form} />
			</Form>
		</FormProvider>
	);
};

const collapsed = (container: HTMLElement) => container.querySelectorAll(".diff-inline-collapsed").length;

describe("ContentCompareSection preview", () => {
	it("collapses the rewritten sentence at the default threshold and opens it at 1", async () => {
		const { container } = render(<Harness />);

		await waitFor(() => expect(collapsed(container)).toBe(1));

		await act(() => formRef?.setValue("contentCompare.collapseThreshold", 1));
		await waitFor(() => expect(collapsed(container)).toBe(0));

		await act(() => formRef?.setValue("contentCompare.collapseThreshold", 0.5));
		await waitFor(() => expect(collapsed(container)).toBe(1));
	});
});
