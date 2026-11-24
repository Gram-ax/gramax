import { registerPublishEntryOpener } from "@ext/git/core/GitPublish/logic/publishEntryOpeners";
import { INBOX_PANEL_ID } from "@ext/inbox/models/consts";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";

/** A note is read and answered in the inbox, so the row that names one opens the inbox. */
registerPublishEntryOpener((entry) => {
	if (entry.type !== "item" || entry.provider?.type !== "inbox") return false;

	const { bringToFront, setIsOpen } = useFloatingPanelStore.getState();
	setIsOpen(INBOX_PANEL_ID, true);
	bringToFront(INBOX_PANEL_ID);
	return true;
});
