import FileInput from "@components/Atoms/FileInput/FileInput";
import UnsavedChangesModal from "@components/UnsavedChangesModal";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { GlassModal, GlassModalBody } from "@ui-kit/GlassModal";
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
	const [startContent, setStartContent] = useState(content ?? "");
	const [value, setValue] = useState(content ?? "");
	const [error, setError] = useState<string | null>(null);
	const [showWarning, setShowWarning] = useState(false);

	useEffect(() => {
		setStartContent(content ?? "");
		setValue(content ?? "");
	}, [content]);

	const change = useCallback((next: string) => {
		setValue(next);
		setError(null);
	}, []);

	const save = useCallback(() => {
		const reason = validate?.(value) ?? null;
		setError(reason);
		setShowWarning(false);
		if (reason) return;
		onSave(value);
		onClose();
	}, [value, validate, onSave, onClose]);

	const requestClose = useCallback(() => {
		if (value !== startContent) return setShowWarning(true);
		onClose();
	}, [value, startContent, onClose]);

	useEffect(() => {
		const handler = (e: KeyboardEvent) => {
			if (e.code === "Enter" && (e.ctrlKey || e.metaKey)) save();
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, [save]);

	return (
		<>
			<GlassModal
				about={description ? { text: description } : undefined}
				actions={
					<Button className="mx-1" onClick={save} size="xs">
						{t("save")}
					</Button>
				}
				dismissible={false}
				icon="file-code"
				kind="HTML"
				onClose={requestClose}
			>
				<GlassModalBody className="gap-4">
					<FileInput
						height="100%"
						language="html"
						onChange={change}
						options={{ minimap: { enabled: false } }}
						style={{ padding: undefined }}
						theme={{ dark: "new-vs-dark", light: "new-vs-light" }}
						value={value}
					/>
					{error && (
						<p className="text-sm text-status-error" role="alert">
							{error}
						</p>
					)}
				</GlassModalBody>
			</GlassModal>
			{showWarning && (
				<UnsavedChangesModal
					isOpen={showWarning}
					onDontSave={onClose}
					onOpenChange={setShowWarning}
					onSave={save}
				/>
			)}
		</>
	);
};

export default HTMLEditor;
