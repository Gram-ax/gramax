import type { GroupValue } from "../../components/roles/Access";

export type GroupData = {
	name: string;
	members: GroupValue[];
	/** Set by GES: an archived group grants nothing until restored. */
	archived?: boolean;
};

export type GroupsSettings = {
	[id: string]: GroupData;
};
