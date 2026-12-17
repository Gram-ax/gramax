import Sidebar from "@components/Layouts/Sidebar";
import { Icon, type IconCode } from "@ui-kit/Icon";

export type LinkItemSidebarProps = {
	title: string;
	iconCode?: string;
};

const LinkItemSidebar = ({ iconCode, title }: LinkItemSidebarProps) => {
	return (
		<div style={{ width: "100%", padding: "5px 10px" }}>
			<Sidebar leftActions={iconCode && [<Icon icon={iconCode as IconCode} key={0} />]} title={title} />
		</div>
	);
};

export default LinkItemSidebar;
