import { Dialog } from "@ui-kit/Dialog";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import type DefaultError from "../../logic/DefaultError";
import GetErrorComponent from "../../logic/GetErrorComponent";
import ErrorConfirmService from "../ErrorConfirmService";

const ErrorModal = ({ error, setError }: { error: DefaultError; setError: Dispatch<SetStateAction<Error>> }) => {
	const [isOpen, setIsOpen] = useState(false);

	useEffect(() => {
		setIsOpen(!!error);
	}, [error]);

	const onClose = async (close?: (v: boolean) => void) => {
		if (ErrorConfirmService.onModalClose) await ErrorConfirmService.onModalClose();
		setError(null);
		setIsOpen(false);
		if (close && typeof close === "function") close(true);
	};

	const onOpen = async () => {
		if (ErrorConfirmService.onModalOpen) await ErrorConfirmService.onModalOpen();
	};

	const onOpenChange = (open: boolean) => {
		setIsOpen(open);
		// Fire-and-forget: the dialog callback is synchronous and nothing awaits the handlers.
		if (!open) void onClose();
		else void onOpen();
	};

	if (error?.props?.errorCode === "silent") return null;

	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			<GetErrorComponent error={error} onCancelClick={onClose} />
		</Dialog>
	);
};

export default ErrorModal;
