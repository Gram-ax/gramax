import type { ReactNode } from "react";

/** Styled here, not via `.article code`: dialog titles sit outside `.article`. */
export const InlineCode = ({ children }: { children: ReactNode }) => (
	// `inline-block` keeps a value from breaking at its hyphen and splitting the background;
	// `leading-tight` stops the chip growing taller than the prose line. `!m-0 !overflow-visible` keep the chip off
	// the code-block rule of `.article code` (margin 1em 0, overflow auto) when the page state sits inside the
	// article: WebKit applies that margin to an inline box and lifts the chip above its line.
	<code className="bg-status-neutral-bg text-primary-fg !m-0 inline-block max-w-full !overflow-visible rounded px-1 py-0.5 font-mono text-[0.9em] leading-tight [overflow-wrap:anywhere]">
		{children}
	</code>
);
