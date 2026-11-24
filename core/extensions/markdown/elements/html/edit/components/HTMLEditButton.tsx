import FileInput from "@components/Atoms/FileInput/FileInput";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent } from "@ui-kit/Dialog";
import { FormFooter, FormHeader } from "@ui-kit/Form";
import { useCallback, useEffect, useState } from "react";

interface HTMLEditorProps {
	content?: string;
	description?: string;
	onSave: (content: string) => void;
	/** Why the code cannot be saved, or `null`; the window stays open with the reason under the code. */
	validate?: (content: string) => string | null;
	onClose: () => void;
}

const HTMLEditor = ({ content, description, onSave, validate, onClose }: HTMLEditorProps) => {
	const [isOpen, setIsOpen] = useState(true);
	const [startContent, setStartContent] = useState(content ?? "");
	const [value, setValue] = useState(content ?? "");
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setStartContent(content ?? "");
		setValue(content ?? "");
	}, [content]);

	const onOpenChange = useCallback(
		(open: boolean) => {
			setIsOpen(open);
			if (!open) onClose();
		},
		[onClose],
	);

	const change = useCallback((next: string) => {
		setValue(next);
		setError(null);
	}, []);

	const save = useCallback(() => {
		const reason = validate?.(value) ?? null;
		setError(reason);
		if (reason) return;
		onSave(value);
		onOpenChange(false);
	}, [value, validate, onSave, onOpenChange]);

	const cancel = useCallback(() => {
		setValue(startContent);
		onOpenChange(false);
	}, [startContent, onOpenChange]);

	useEffect(() => {
		const handler = (e: KeyboardEvent) => {
			if (!isOpen) return;
			if (e.code === "Enter" && (e.ctrlKey || e.metaKey)) save();
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, [isOpen, save]);

	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			<DialogContent data-modal-root size="L">
				<FormHeader
					description={description ?? t("edit-html-description")}
					icon="code"
					title={t("edit-html")}
				/>
				<DialogBody className="space-y-4">
					<FileInput
						height={"100%"}
						language={"html"}
						onChange={change}
						style={{ padding: undefined }}
						theme={{ dark: "new-vs-dark", light: "light" }}
						value={value}
					/>
					{error && (
						<p className="text-sm text-status-error" role="alert">
							{error}
						</p>
					)}
				</DialogBody>
				<FormFooter
					primaryButton={<Button onClick={save}>{t("save")}</Button>}
					secondaryButton={
						<Button onClick={cancel} variant="outline">
							{t("cancel")}
						</Button>
					}
				/>
			</DialogContent>
		</Dialog>
	);
};

export default HTMLEditor;
