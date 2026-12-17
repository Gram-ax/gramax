import PureLink, { LinkTheme } from "@components/Atoms/PureLink";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Dialog } from "@ui-kit/Dialog";
import { FloatingIconButton } from "@ui-kit/FloatingPanel/components/FloatingIconButton";
import { GlassPanel, GlassPanelFrame, GlassPanelHeader, WindowCloseButton } from "@ui-kit/GlassPanel";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { WITHOUT_KIT_MOTION } from "@ui-kit/SettingsWindow";
import { DialogContent, DialogTitle } from "ics-ui-kit/components/dialog";
import { type CSSProperties, type HTMLAttributes, type ReactNode, useRef } from "react";

export interface GlassModalProps {
	/** What is open, as the insert menu names it: the scenario's or the diagram's icon and kind. */
	icon: IconCode;
	kind: string;
	/** What the kind is and, once help has a page on it, where to read more: behind the ⓘ next to the kind. */
	about?: { text: string; href?: string };
	name?: string;
	/** The main action as a worded button, the rare ones as icons before it. */
	actions?: ReactNode;
	/** The sheet is another size of something still open: its own button in `actions` takes it back. */
	hideClose?: boolean;
	/** An editor turns it off: Escape cancels its tools, and a click past the sheet must not throw the work away. */
	dismissible?: boolean;
	onClose: () => void;
	children: ReactNode;
}

// Placed like the expanded settings window: the kit's centring translate and its slide are off, the insets size it.
const EXPANDED_WINDOW = {
	width: "auto",
	height: "auto",
	maxWidth: "none",
	maxHeight: "none",
	transform: "none",
	...WITHOUT_KIT_MOTION,
} as CSSProperties;

const About = ({ kind, about }: { kind: string; about: GlassModalProps["about"] }) => (
	<Popover>
		<PopoverTrigger asChild>
			<FloatingIconButton aria-label={`${kind}: ${t("more")}`} className="size-6 p-1" icon="info" />
		</PopoverTrigger>
		<PopoverContent align="start" className="w-80 text-sm font-normal leading-relaxed">
			{/* The same text with a link to help as HealthcheckIntro, the ⓘ of the error check window. */}
			<p className="text-primary-fg">
				{about.text}
				{about.href && (
					<>
						{" "}
						<PureLink href={about.href} linkTheme={LinkTheme.DEFAULT} target="_blank">
							{t("more")}
						</PureLink>
					</>
				)}
			</p>
		</PopoverContent>
	</Popover>
);

/** A glass sheet over the dimmed app for looking at one thing in full: a scenario map, a diagram, a source. */
export const GlassModal = ({
	icon,
	kind,
	about,
	name,
	actions,
	hideClose,
	dismissible = true,
	onClose,
	children,
}: GlassModalProps) => {
	const contentRef = useRef<HTMLDivElement>(null);
	const keepOpen = (event: Event) => !dismissible && event.preventDefault();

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

	return (
		<Dialog onOpenChange={(open) => !open && onClose()} open>
			<DialogContent
				aria-describedby={undefined}
				className={cn(
					"inset-2 h-auto w-auto max-h-none md:inset-6 lg:inset-6 lg:max-h-none",
					"rounded-2xl border-0 bg-transparent shadow-none outline-hidden",
				)}
				// The same handles as the kit's DialogContent: to tests, a glass window is the modal on screen.
				data-qa="modal-content"
				data-testid="modal"
				onEscapeKeyDown={keepOpen}
				onInteractOutside={keepOpen}
				// The sheet itself, not its first button: a focused ⓘ would show its ring on every opening.
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					contentRef.current?.focus({ preventScroll: true });
				}}
				// The kit's dimmed overlay is the one the app paints in the glass overlay colour: see ui-kit/index.css.
				overlayType="dimmed"
				ref={contentRef}
				showCloseButton={false}
				style={EXPANDED_WINDOW}
			>
				<DialogTitle className="sr-only">{name ? `${kind}: ${name}` : kind}</DialogTitle>
				{/* Denser than the window material: at 88% small code tokens fall under 4.5:1. The kit's alpha scale is inverted: alpha-10 is 90% opaque. */}
				<GlassPanel
					className="relative h-full w-full overflow-hidden bg-white/90 dark:bg-alpha-10"
					elevation="lg"
					material="window"
				>
					<GlassPanelFrame
						header={
							<GlassPanelHeader
								actions={actions}
								className={cn("p-0 pb-0 pl-5 pt-3", hideClose ? "pr-3.5" : "pr-12")}
								title={title}
							/>
						}
					>
						{children}
					</GlassPanelFrame>
					{!hideClose && <WindowCloseButton onClick={onClose} />}
				</GlassPanel>
			</DialogContent>
		</Dialog>
	);
};

export const GlassModalBody = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
	<div className={cn("flex min-h-0 flex-1 flex-col p-4", className)} data-modal-root {...props} />
);
