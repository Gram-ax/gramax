import useIsClient from "@core-ui/hooks/useIsClient";
import { CopyButton } from "@ui-kit/CopyButton";

export const CodeBlockCopyButton = ({ text }: { text: string }) => {
	// A server has no clipboard, so the page hydrates without the button and gets it right after.
	const isClient = useIsClient();
	if (!isClient) return null;
	return (
		<div
			className="absolute right-2 top-2 z-10 opacity-0 group-hover/code:opacity-100 focus-within:opacity-100"
			contentEditable={false}
		>
			<CopyButton className="h-[2em] w-[2em] bg-background" text={text} />
		</div>
	);
};
