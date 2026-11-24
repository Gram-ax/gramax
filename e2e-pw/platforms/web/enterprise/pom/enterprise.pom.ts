import { env } from "@utils/utils";

export type Creds = {
	username: string;
	password: string;
};

export type EnterpriseRole = "catalogOwner" | "editor" | "reader" | "reviewer" | "workspaceOwner";

export default class EnterpriseCreds {
	get authEndpointUrl(): string {
		return env("GES_URL");
	}

	get catalogOwner(): Creds {
		return {
			username: env("E2E_TEST_CATALOG_OWNER_USERNAME"),
			password: env("E2E_TEST_CATALOG_OWNER_PASSWORD"),
		};
	}

	get workspaceOwner(): Creds {
		return {
			username: env("E2E_TEST_WORKSPACE_OWNER_USERNAME"),
			password: env("E2E_TEST_WORKSPACE_OWNER_PASSWORD"),
		};
	}

	get reviewer(): Creds {
		return {
			username: env("E2E_TEST_REVIEWER_USERNAME"),
			password: env("E2E_TEST_REVIEWER_PASSWORD"),
		};
	}

	get reader(): Creds {
		return {
			username: env("E2E_TEST_READER_USERNAME"),
			password: env("E2E_TEST_READER_PASSWORD"),
		};
	}

	get editor(): Creds {
		return {
			username: env("E2E_TEST_EDITOR_USERNAME"),
			password: env("E2E_TEST_EDITOR_PASSWORD"),
		};
	}

	forRole(role: EnterpriseRole): Creds {
		return this[role];
	}
}
