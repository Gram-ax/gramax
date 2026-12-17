import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogPrimitiveAction,
	AlertDialogPrimitiveCancel,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { Button } from "@ui-kit/Button";
import type { ReactNode } from "react";

export type UnsavedChangesProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onDiscard: () => void;

	title: ReactNode;
	description: ReactNode;
	discardText: string;
	keepEditingText: string;
};

export const UnsavedChanges = (props: UnsavedChangesProps) => {
	const { open, onOpenChange, onDiscard, title, description, discardText, keepEditingText } = props;

	const handleDiscard = () => {
		onDiscard();
		onOpenChange(false);
	};

	return (
		<AlertDialog onOpenChange={onOpenChange} open={open}>
			<AlertDialogContent className="focus-visible:outline-hidden">
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogPrimitiveAction asChild>
						<Button onClick={handleDiscard} status="error" type="button" variant="outline">
							{discardText}
						</Button>
					</AlertDialogPrimitiveAction>
					<AlertDialogPrimitiveCancel asChild>
						<Button type="button" variant="primary">
							{keepEditingText}
						</Button>
					</AlertDialogPrimitiveCancel>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};
