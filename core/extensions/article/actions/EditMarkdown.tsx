import FileInput from "@components/Atoms/FileInput/FileInput";
import { GRAMAX_MARKDOWN_LANGUAGE } from "@components/Atoms/FileInput/languageConfig/configs/markdown";
import UnsavedChangesModal from "@components/UnsavedChangesModal";
import useTrigger from "@core-ui/triggers/useTrigger";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { GlassModal, GlassModalBody } from "@ui-kit/GlassModal";
import { useCallback, useEffect, useState } from "react";

interface FileEditorProps {
	loadContent: () => Promise<string>;
	saveContent: (content: string) => Promise<unknown>;
	onClose?: () => void;
}

const EditMarkdown = ({ loadContent, saveContent, onClose }: FileEditorProps) => {
	const [loaded, setLoaded] = useState<string>(null);
	const [value, setValue] = useState<string>(null);
	const [showWarning, setShowWarning] = useState(false);
	const [key, emit] = useTrigger();

	// biome-ignore lint/correctness/useExhaustiveDependencies: loads once, on opening
	useEffect(() => {
		void loadContent().then((content) => {
			emit();
			setLoaded(content);
			setValue(content);
		});
	}, []);

	const close = useCallback(() => onClose?.(), [onClose]);

	const save = useCallback(async () => {
		await saveContent(value);
		close();
	}, [value, saveContent, close]);

	const requestClose = useCallback(() => {
		if (value !== loaded) return setShowWarning(true);
		close();
	}, [value, loaded, close]);

	return (
		<>
			<GlassModal
				actions={
					<Button className="mx-1" disabled={loaded === null} onClick={save} size="xs">
						{t("save")}
					</Button>
				}
				dismissible={false}
				icon="file-pen"
				kind={t("article.markdown-edit.title")}
				onClose={requestClose}
			>
				<GlassModalBody>
					<FileInput
						height="100%"
						key={key}
						language={GRAMAX_MARKDOWN_LANGUAGE}
						onChange={setValue}
						options={{ minimap: { enabled: false } }}
						style={{ padding: undefined }}
						theme={{ dark: "new-vs-dark", light: "new-vs-light" }}
						value={value}
					/>
				</GlassModalBody>
			</GlassModal>
			{showWarning && (
				<UnsavedChangesModal
					isOpen={showWarning}
					onDontSave={close}
					onOpenChange={setShowWarning}
					onSave={save}
				/>
			)}
		</>
	);
};

export default EditMarkdown;
