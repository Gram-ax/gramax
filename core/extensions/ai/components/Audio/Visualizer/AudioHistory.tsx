import useWatch from "@core-ui/hooks/useWatch";
import AudioRecorderService from "@ext/ai/components/Audio/AudioRecorderService";
import type { AudioHistoryItem } from "@ext/ai/models/types";
import t from "@ext/localization/locale/translate";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { GlassToolbarIcon, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";
import { Icon } from "@ui-kit/Icon";
import { memo, useMemo, useState } from "react";

const AudioHistory = ({ disabled, onClick }: { disabled?: boolean; onClick?: (audio: AudioHistoryItem) => void }) => {
	const { recordedAudio } = AudioRecorderService.value;
	const [history, setHistory] = useState<AudioHistoryItem[]>(recordedAudio.current);
	const isDisabled = disabled || !history.length;

	useWatch(() => {
		setHistory(recordedAudio.current);
	}, [recordedAudio.current]);

	const memoChildren = useMemo(() => {
		return history.map((audio) => (
			<DropdownMenuItem key={audio.name} onSelect={() => onClick?.(audio)}>
				<Icon icon="file-audio" />
				{audio.name}
			</DropdownMenuItem>
		));
	}, [history, onClick]);

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<GlassToolbarToggleButton disabled={isDisabled} tooltipText={t("ai.transcribe.history")}>
					<GlassToolbarIcon icon="history" />
				</GlassToolbarToggleButton>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">{memoChildren}</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default memo(AudioHistory);
