import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import PlayerIcon from "@ext/markdown/elements/video/render/components/player/PlayerIcon";
import { PLAYER_MATERIAL, PLAYER_MOTION } from "@ext/markdown/elements/video/render/components/player/playerMaterial";
import { CircleButton } from "@ui-kit/Button";

interface VideoPipPlaceholderProps {
	background: string | null;
	onReturn: () => void;
}

const VideoPipPlaceholder = ({ background, onReturn }: VideoPipPlaceholderProps) => (
	<div
		className={cn(
			"absolute inset-0 grid cursor-default place-items-center bg-black animate-in fade-in-0",
			PLAYER_MOTION,
		)}
	>
		{background && <img alt="" className="absolute inset-0 size-full object-contain" src={background} />}
		<div className="absolute inset-0 bg-black/50" />
		<div className="relative flex flex-col items-center gap-3 px-4 text-center text-white">
			<PlayerIcon className="size-7 text-white/80" icon="picture-in-picture-2" />
			<p className="text-sm">{t("editor.video.player.pip-active")}</p>
			<div className="flex flex-col items-center gap-1.5">
				<CircleButton
					aria-label={t("editor.video.player.pip-return")}
					className={cn(PLAYER_MATERIAL, "size-11 border-white/10 shadow-none hover:bg-black/55")}
					icon="undo-2"
					onClick={onReturn}
				/>
				<span aria-hidden className="text-xs text-white/80">
					{t("editor.video.player.pip-return")}
				</span>
			</div>
		</div>
	</div>
);

export default VideoPipPlaceholder;
