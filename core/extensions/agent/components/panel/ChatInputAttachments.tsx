import type { PendingVoiceRemoval } from "@ext/agent/components/hooks/usePendingVoiceRemovals";
import { AttachmentRow } from "@ext/agent/components/panel/AttachmentRow";
import { DraftImageAttachment } from "@ext/agent/components/panel/DraftImageAttachment";
import { FileAttachmentTile } from "@ext/agent/components/panel/FileAttachmentTile";
import { VoiceDeletionNotice } from "@ext/agent/components/panel/VoiceDeletionNotice";
import { VoiceMessage, type VoiceTranscriptStatus } from "@ext/agent/components/panel/VoiceMessage";
import { isImageAttachment, isVoiceAttachment, type VoiceAttachment } from "@ext/agent/components/utils/attachment";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";

type Transcription = {
	transcribingPaths: string[];
	onTranscribe: (attachment: VoiceAttachment) => void;
	onKeepTextOnly: (attachment: VoiceAttachment) => void;
};

type Removals = {
	pending: PendingVoiceRemoval[];
	onRemove: (attachment: VoiceAttachment) => void;
	onUndo: (removal: PendingVoiceRemoval) => void;
	onExpire: (removal: PendingVoiceRemoval) => void;
};

type Props = {
	attachments: StoredAttachment[];
	onRemove: (attachment: StoredAttachment) => void;
	removals: Removals;
	transcription?: Transcription;
};

type VoiceItem = { kind: "voice"; attachment: VoiceAttachment } | { kind: "removed"; removal: PendingVoiceRemoval };

const toVoiceItems = (attachments: StoredAttachment[], pending: PendingVoiceRemoval[]): VoiceItem[] => {
	const items: (VoiceItem | { kind: "file" })[] = attachments.map((attachment) =>
		isVoiceAttachment(attachment) ? { kind: "voice", attachment } : { kind: "file" },
	);
	for (const removal of [...pending].sort((a, b) => a.index - b.index)) {
		items.splice(Math.min(removal.index, items.length), 0, { kind: "removed", removal });
	}
	return items.filter((item): item is VoiceItem => item.kind !== "file");
};

const getTranscriptStatus = (attachment: VoiceAttachment, transcribingPaths: string[]): VoiceTranscriptStatus => {
	if (transcribingPaths.includes(attachment.storagePath)) return "loading";
	return attachment.voice.transcript === null ? "none" : "done";
};

const toTranscript = (attachment: VoiceAttachment, transcription: Transcription) => {
	const status = getTranscriptStatus(attachment, transcription.transcribingPaths);
	const onClick =
		status === "done" ? transcription.onKeepTextOnly : status === "none" ? transcription.onTranscribe : null;
	return { status, onClick: () => onClick?.(attachment) };
};

export const ChatInputAttachments = ({ attachments, onRemove, removals, transcription }: Props) => {
	const voiceItems = toVoiceItems(attachments, removals.pending);
	const files = attachments.filter((attachment) => !isVoiceAttachment(attachment));

	return (
		<div className="mb-1 flex flex-col gap-1">
			{voiceItems.map((item) =>
				item.kind === "removed" ? (
					<VoiceDeletionNotice
						className="w-full"
						key={item.removal.attachment.storagePath}
						onExpire={() => removals.onExpire(item.removal)}
						onUndo={() => removals.onUndo(item.removal)}
					/>
				) : (
					<VoiceMessage
						attachment={item.attachment}
						className="w-full"
						key={item.attachment.storagePath}
						onRemove={() => removals.onRemove(item.attachment)}
						transcript={transcription && toTranscript(item.attachment, transcription)}
					/>
				),
			)}
			{files.length > 0 && (
				<AttachmentRow>
					{files.map((attachment) =>
						isImageAttachment(attachment) ? (
							<DraftImageAttachment
								attachment={attachment}
								key={attachment.storagePath}
								onRemove={() => onRemove(attachment)}
							/>
						) : (
							<FileAttachmentTile
								key={attachment.storagePath}
								mime={attachment.mime}
								name={attachment.originalFilename}
								onRemove={() => onRemove(attachment)}
							/>
						),
					)}
				</AttachmentRow>
			)}
		</div>
	);
};
