import type { Property } from "@ext/properties/models";

export interface PropertyValueProps {
	disabled: boolean;
	isAssigned: boolean;
	property: Property;
	onDelete: (propertyId: string) => void;
	onSubmit: (propertyId: string, value?: string) => void;
}
