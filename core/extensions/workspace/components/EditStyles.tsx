import FileInput from "@components/Atoms/FileInput/FileInput";
import UnsavedChangesModal from "@components/UnsavedChangesModal";
import { useUiLanguage } from "@core-ui/ContextServices/Language";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { GlassModal, GlassModalBody } from "@ui-kit/GlassModal";
import { cloneElement, type MouseEvent, type ReactElement, useCallback, useState } from "react";

interface EditStylesProps {
	children: ReactElement;
	customCss?: string;
	setCustomCss?: (css: string) => void;
	className?: string;
}

const useCssDocsUrl = () =>
	useUiLanguage() === "ru"
		? "https://gram.ax/resources/docs/space/css-styles"
		: "https://gram.ax/resources/docs/en/space/css-styles";

const EditStyles = ({ children, customCss, setCustomCss }: EditStylesProps) => {
	const [cssOnOpen, setCssOnOpen] = useState<string>(null);
	const [showWarning, setShowWarning] = useState(false);
	const docsUrl = useCssDocsUrl();
	const isOpen = cssOnOpen !== null;

	const open = () => setCssOnOpen(customCss ?? "");
	const close = useCallback(() => setCssOnOpen(null), []);

	const cancelEdit = useCallback(() => {
		setCustomCss(cssOnOpen);
		close();
	}, [setCustomCss, cssOnOpen, close]);

	const requestClose = useCallback(() => {
		if ((customCss ?? "") !== cssOnOpen) return setShowWarning(true);
		close();
	}, [customCss, cssOnOpen, close]);

	const trigger = cloneElement(children, {
		onClick: (event: MouseEvent) => {
			children.props.onClick?.(event);
			open();
		},
	});

	return (
		<>
			{trigger}
			{isOpen && (
				<GlassModal
					about={{ text: t("workspace.css-styles-description"), href: docsUrl }}
					actions={
						<Button className="mx-1" onClick={close} size="xs">
							{t("continue")}
						</Button>
					}
					dismissible={false}
					icon="palette"
					kind={t("workspace.css-style")}
					onClose={requestClose}
				>
					<GlassModalBody>
						<FileInput
							height="100%"
							language="css"
							onChange={setCustomCss}
							options={{ minimap: { enabled: false } }}
							style={{ padding: undefined }}
							theme={{ dark: "new-vs-dark", light: "new-vs-light" }}
							value={customCss}
						/>
					</GlassModalBody>
				</GlassModal>
			)}
			{showWarning && (
				<UnsavedChangesModal
					isOpen={showWarning}
					onDontSave={cancelEdit}
					onOpenChange={setShowWarning}
					onSave={close}
				/>
			)}
		</>
	);
};

export default EditStyles;
