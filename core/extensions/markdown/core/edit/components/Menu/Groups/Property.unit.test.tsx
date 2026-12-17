import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type { PropertyEditorProps } from "@ext/properties/components/Modals/PropertyEditor";
import { type Property, PropertyTypes } from "@ext/properties/models";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type { ReactNode } from "react";
import PropertyMenuGroup from "./Property";

const mockSaveCatalogProperty = jest.fn();

jest.mock("@ext/properties/components/PropertyService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: { value: { properties: new Map() } },
}));
jest.mock("@ext/properties/logic/hooks/useUpdateCatalogProperty", () => ({
	useUpdateCatalogProperty: () => mockSaveCatalogProperty,
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Dropdown", () => {
	const Container = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
	return {
		DropdownEmpty: Container,
		DropdownMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect?: () => void }) => (
			<button onClick={onSelect} type="button">
				{children}
			</button>
		),
		DropdownMenuSearchItem: () => null,
		DropdownMenuSeparator: () => null,
		DropdownMenuSub: Container,
		DropdownMenuSubContent: Container,
		DropdownMenuSubTrigger: Container,
		useSearchableMenu: () => ({ search: "", setSearch: jest.fn(), filterItems: (items: unknown[]) => items }),
	};
});

const openNewProperty = () => {
	const commands = { setInlineProperty: jest.fn(), setBlockProperty: jest.fn() };
	render(<PropertyMenuGroup editor={{ commands } as unknown as Editor} />);
	fireEvent.click(screen.getByRole("button", { name: "properties.add" }));
	expect(ModalToOpenService.setValue).toHaveBeenCalledWith(
		ModalToOpen.PropertySettings,
		expect.objectContaining({ data: null }),
	);
	const props = jest.mocked(ModalToOpenService.setValue).mock.calls[0][1] as PropertyEditorProps;
	return { commands, props };
};

describe("insertion menu property editor", () => {
	beforeEach(() => {
		jest.spyOn(ModalToOpenService, "setValue").mockImplementation();
		jest.spyOn(ModalToOpenService, "resetValue").mockImplementation();
		mockSaveCatalogProperty.mockReset();
	});

	afterEach(() => jest.restoreAllMocks());

	it.each([PropertyTypes.text, PropertyTypes.blockMd])(
		"saves and then inserts a new %s property before clearing the modal",
		async (type) => {
			const { commands, props } = openNewProperty();
			const property: Property = { id: "owner", name: "Owner", type };

			await props.onSubmit(property);

			const insert = type === PropertyTypes.blockMd ? commands.setBlockProperty : commands.setInlineProperty;
			expect(mockSaveCatalogProperty).toHaveBeenCalledWith(property);
			expect(insert).toHaveBeenCalledWith({ bind: property.id });
			expect(ModalToOpenService.resetValue).toHaveBeenCalledTimes(1);
			expect(mockSaveCatalogProperty.mock.invocationCallOrder[0]).toBeLessThan(
				insert.mock.invocationCallOrder[0],
			);
		},
	);

	it("keeps the modal and does not insert until saving finishes", async () => {
		let finishSave: () => void;
		mockSaveCatalogProperty.mockReturnValue(
			new Promise<void>((resolve) => {
				finishSave = resolve;
			}),
		);
		const { commands, props } = openNewProperty();

		const submission = props.onSubmit({ id: "owner", name: "Owner", type: PropertyTypes.text });
		expect(commands.setInlineProperty).not.toHaveBeenCalled();
		expect(ModalToOpenService.resetValue).not.toHaveBeenCalled();

		finishSave();
		await submission;
		expect(commands.setInlineProperty).toHaveBeenCalledWith({ bind: "owner" });
		expect(ModalToOpenService.resetValue).toHaveBeenCalledTimes(1);
	});

	it("does not insert a property node when saving fails so retry does not duplicate it", async () => {
		const failure = new Error("Save failed");
		let failSave: (error: Error) => void;
		mockSaveCatalogProperty.mockReturnValue(
			new Promise<void>((_resolve, reject) => {
				failSave = reject;
			}),
		);
		const { commands, props } = openNewProperty();

		const submission = props.onSubmit({ id: "owner", name: "Owner", type: PropertyTypes.text });
		const rejectedSubmission = expect(submission).rejects.toBe(failure);
		failSave(failure);
		await rejectedSubmission;
		expect(commands.setInlineProperty).not.toHaveBeenCalled();
		expect(ModalToOpenService.resetValue).not.toHaveBeenCalled();
	});
});
