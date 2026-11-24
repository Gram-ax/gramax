import type { Node } from "@tiptap/pm/model";
import { useCallback } from "react";
import { useAgentChatVisibility } from "../hooks/useAgentChatVisibility";
import { DiscussInChatButton } from "./DiscussInChat";

const DiscussNodeInChat = ({ node }: { node: Node }) => {
	const { showToggle } = useAgentChatVisibility();
	const getText = useCallback(() => node.textContent, [node]);

	return showToggle && <DiscussInChatButton getText={getText} />;
};

export default DiscussNodeInChat;
