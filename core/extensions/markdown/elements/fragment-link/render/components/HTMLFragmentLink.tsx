import type { FragmentLinkAttributes } from "@ext/markdown/elements/fragment-link/render/model/fragmentLink";
import type { ReactNode } from "react";

interface HTMLFragmentLinkProps extends Partial<FragmentLinkAttributes> {
	children?: ReactNode;
}

const HTMLFragmentLink = ({ id, type, branch, children }: HTMLFragmentLinkProps) => (
	<span data-fragment-branch={branch || undefined} data-fragment-link={id} data-fragment-type={type || undefined}>
		{children}
	</span>
);

export default HTMLFragmentLink;
