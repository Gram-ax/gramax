import Path from "@core/FileProvider/Path/Path";
import { toast } from "@ui-kit/Toast";

// Inline code outside `.article`: the same tokens as an article's inline code span.
const FileName = ({ children }: { children: string }) => (
	<code className="rounded-[var(--radius-small)] bg-[var(--color-code-bg)] p-0.5">{children}</code>
);

interface ShowExportSavedToastProps {
	title: string;
	path: string;
	showInFolderLabel: string;
	showInFolder: (path: string) => void | Promise<void>;
}

export const showExportSavedToast = ({ title, path, showInFolderLabel, showInFolder }: ShowExportSavedToastProps) =>
	// Without size and focus the frame, the layout and the button each fall back to a different ui-kit
	// default: a grey button on the green frame, and a layout that drops the description.
	toast(title, {
		status: "success",
		size: "lg",
		focus: "medium",
		description: <FileName>{new Path(path).nameWithExtension}</FileName>,
		primaryAction: {
			title: showInFolderLabel,
			onClick: () => void showInFolder(path),
		},
	});
