import { Table as UiTable } from "ics-ui-kit/components/table";
import { type ComponentPropsWithoutRef, type ElementRef, forwardRef } from "react";

export const Table = forwardRef<ElementRef<typeof UiTable>, ComponentPropsWithoutRef<typeof UiTable>>((props, ref) => (
	<UiTable data-ui-kit ref={ref} {...props} />
));

Table.displayName = "Table";
