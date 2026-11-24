import Link from "@components/Atoms/Link";
import { useHomeLink } from "@components/HomePage/hooks/useHomeLink";
import type { ReactNode } from "react";

export const TopBarHomeLink = ({ children }: { children: ReactNode }) => {
	const home = useHomeLink();
	if (!home) return null;

	return (
		<Link className="home" dataQa="home-page-button" href={home}>
			{children}
		</Link>
	);
};

export default TopBarHomeLink;
