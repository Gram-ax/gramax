import t from "@ext/localization/locale/translate";
import { FloatingIconButton } from "@ui-kit/FloatingPanel/components/FloatingIconButton";
import { GlassPanel, GlassPanelFrame, GlassPanelHeader } from "@ui-kit/GlassPanel";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";

export interface GlassModalProps {
	/** What is open, as the insert menu names it: the scenario's or the diagram's icon and kind. */
	icon: IconCode;
	kind: string;
	/** What the kind is: behind the ⓘ next to the kind. */
	about?: string;
	name?: string;
	onClose: () => void;
	children: ReactNode;
}

const About = ({ kind, about }: { kind: string; about: GlassModalProps["about"] }) => (
	<Popover>
		<PopoverTrigger asChild>
			<FloatingIconButton aria-label={`${kind}: ${t("more")}`} className="size-6 p-1" icon="info" />
		</PopoverTrigger>
		<PopoverContent align="start" className="w-80 text-sm font-normal leading-relaxed">
			<p className="text-primary-fg">{about}</p>
		</PopoverContent>
	</Popover>
);

/** A glass sheet over the dimmed app for looking at one thing in full: a scenario map, a diagram. */
export const GlassModal = ({ icon, kind, about, name, onClose, children }: GlassModalProps) => {
	useEffect(() => {
		// An open popover or menu inside takes Escape first and marks it handled.
		const onKey = (event: KeyboardEvent) => event.key === "Escape" && !event.defaultPrevented && onClose();
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [onClose]);

	const title = (
		<>
			<span className="flex shrink-0 items-center gap-1.5 text-primary-fg">
				<Icon className="size-[1.125rem] shrink-0" icon={icon} />
				{kind}
				{about && <About about={about} kind={kind} />}
			</span>
			{name && <span className="ml-2 truncate font-normal text-muted">{name}</span>}
		</>
	);

	return createPortal(
		<div className="glass-modal fixed inset-0 z-[var(--z-index-overlay)]">
			<div className="absolute inset-0 bg-black/30 backdrop-blur-[2px] animate-in fade-in-0" onClick={onClose} />
			<GlassPanel
				aria-label={name ? `${kind}: ${name}` : kind}
				aria-modal
				className="absolute inset-2 overflow-hidden animate-in fade-in-0 zoom-in-95 md:inset-6"
				elevation="lg"
				role="dialog"
			>
				<GlassPanelFrame header={<GlassPanelHeader onClose={onClose} title={title} />}>
					{children}
				</GlassPanelFrame>
			</GlassPanel>
		</div>,
		document.body,
	);
};
