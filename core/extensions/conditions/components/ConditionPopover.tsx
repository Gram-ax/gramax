import { ConditionEditor, type ConditionEditorProps } from "@ext/conditions/components/ConditionEditor";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { type ReactNode, useState } from "react";

export interface ConditionPopoverProps extends Omit<ConditionEditorProps, "onSave" | "onRemove" | "onCancel"> {
	onChange: (value: string[] | null) => void;
	onOpenChange?: (open: boolean) => void;
	align?: "start" | "center" | "end";
}

export const ConditionPopover = ({
	children,
	onChange,
	onOpenChange,
	align = "start",
	...editor
}: ConditionPopoverProps & { children: ReactNode }) => {
	const [open, setOpenState] = useState(false);

	const setOpen = (next: boolean) => {
		setOpenState(next);
		onOpenChange?.(next);
	};

	const commit = (value: string[] | null) => {
		onChange(value);
		setOpen(false);
	};

	return (
		<Popover modal={false} onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>{children}</PopoverTrigger>
			<ComponentVariantProvider variant="glass">
				<PopoverContent align={align} className="w-[360px] max-w-[calc(100vw-2rem)]">
					<ConditionEditor
						{...editor}
						onCancel={() => setOpen(false)}
						onRemove={() => commit(null)}
						onSave={commit}
					/>
				</PopoverContent>
			</ComponentVariantProvider>
		</Popover>
	);
};
