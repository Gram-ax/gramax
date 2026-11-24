import { InitStorageForm } from "@ext/storage/components/InitStorage";
import { Dialog, DialogContent } from "@ui-kit/Dialog";
import { useCallback, useState } from "react";

/** The status-bar storage form, opened via `ModalToOpenService` by callers with no trigger, such as an error dialog. */
const InitStorageModal = ({ onClose }: { onClose?: () => void }) => {
	const [isOpen, setIsOpen] = useState(true);

	const close = useCallback(() => {
		setIsOpen(false);
		onClose?.();
	}, [onClose]);

	return (
		<Dialog onOpenChange={(open) => !open && close()} open={isOpen}>
			<DialogContent>
				<InitStorageForm onClose={close} />
			</DialogContent>
		</Dialog>
	);
};

export default InitStorageModal;
