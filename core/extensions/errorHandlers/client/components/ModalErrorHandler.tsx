import sendBug from "@ext/bugsnag/logic/sendBug";
import { ErrorDialog, ErrorDialogSections, Paragraphs } from "@ext/errorHandlers/client/components/ErrorDialog";
import ErrorHandler, { type ErrorHandlerProps } from "@ext/errorHandlers/client/components/ErrorHandler";
import t from "@ext/localization/locale/translate";

interface ModalErrorHandlerProps extends ErrorHandlerProps {
	onClose: () => void;
	onError?: () => void;
	/** Off inside an already rendered dialog, or the error would open a second overlay. */
	withDialogContent?: boolean;
}

class ModalErrorHandler extends ErrorHandler<ModalErrorHandlerProps> {
	override renderError() {
		const Dialog = this.props.withDialogContent ? ErrorDialog : ErrorDialogSections;
		const onRefresh = () => {
			this.props.onClose();
			window.location.reload();
		};

		return (
			<Dialog
				// The boundary catches a raw `Error`, not a `DefaultError`, so the cause has to
				// be handed over explicitly — there is no `props.showCause` to read.
				details={{ cause: this.state.error }}
				onCancelClick={this.props.onClose}
				primaryButton={{ text: t("refresh"), onClick: onRefresh }}
				secondaryButton={{ text: t("cancel"), onClick: this.props.onClose }}
				title={t("app.error.command-failed.title")}
			>
				<Paragraphs nodes={t("app.error.command-failed.body")} />
			</Dialog>
		);
	}

	override componentDidCatch(error: Error): void {
		this.props.onError?.();
		void sendBug(error);
	}
}

export default ModalErrorHandler;
