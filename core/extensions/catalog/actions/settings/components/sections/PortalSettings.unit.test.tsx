import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { type UseFormReturn, useForm } from "react-hook-form";
import { PortalSettings } from "./PortalSettings";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

let form: UseFormReturn<FormData>;

const Harness = ({ portal }: { portal: FormData["portal"] }) => {
	form = useForm<FormData>({ defaultValues: { portal } });
	return (
		<>
			<PortalSettings form={form} />
			<output data-testid="dirty">{String(form.formState.isDirty)}</output>
		</>
	);
};

const allOn = { rating: true, comments: true, download: true };
const switchOf = (name: string) => screen.getByLabelText(`forms.catalog-edit-props.props.portal.${name}.name`);

describe("PortalSettings", () => {
	test("shows the three switches in the state the catalog has", () => {
		render(<Harness portal={{ rating: false, comments: true, download: false }} />);

		expect(switchOf("rating").getAttribute("aria-checked")).toBe("false");
		expect(switchOf("comments").getAttribute("aria-checked")).toBe("true");
		expect(switchOf("download").getAttribute("aria-checked")).toBe("false");
	});

	test("turning a switch off changes the form and marks it as edited", () => {
		render(<Harness portal={allOn} />);

		fireEvent.click(switchOf("rating"));

		expect(form.getValues("portal")).toEqual({ rating: false, comments: true, download: true });
		expect(screen.getByTestId("dirty").textContent).toBe("true");
	});

	test("turning it back on restores the value", () => {
		render(<Harness portal={{ ...allOn, comments: false }} />);

		act(() => fireEvent.click(switchOf("comments")));

		expect(form.getValues("portal.comments")).toBe(true);
	});
});
