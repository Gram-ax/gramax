/**
 * @jest-environment node
 */
import type { AppConfig } from "@app/config/AppConfig";
import SettingsResolver from "@ext/settings/logic/SettingsResolver";
import type { SettingsStore } from "@ext/settings/logic/SettingsStore";
import { EnterpriseWorkspace } from "./EnterpriseWorkspace";

jest.mock("@core/Hash/Hasher", () => ({
	XxHash: {
		hasher: () => ({
			hash() {
				return this;
			},
			finalize: () => "hash",
		}),
	},
}));

const envConfig = {
	services: {
		gitProxy: { url: "https://env.example/git-proxy" },
		auth: { url: "https://env.example/auth" },
		diagramRenderer: { url: "https://env.example/diagram-renderer" },
	},
	enterprise: {},
} as unknown as AppConfig;

const emptyAppStore = { read: () => ({}) } as unknown as SettingsStore;

const createWorkspace = (values: Record<string, unknown>) => {
	const config = {
		inner: () => values,
		get: (key: string) => values[key],
		set: (key: string, value: unknown) => {
			values[key] = value;
		},
		delete: (key: string) => {
			delete values[key];
		},
		save: jest.fn(),
	};
	const emptyTemplates = {
		list: async () => [],
		getContent: async () => undefined,
		add: jest.fn(),
		delete: jest.fn(),
	};
	const workspace = Object.create(EnterpriseWorkspace.prototype) as EnterpriseWorkspace;
	Reflect.set(workspace, "_searchSynonyms", []);
	Reflect.set(workspace, "_config", config);
	Reflect.set(workspace, "_assets", {
		style: { getContent: async () => null, delete: jest.fn(), setContent: jest.fn() },
		logo: { getAll: async () => ({ light: null, dark: null }), delete: jest.fn(), set: jest.fn() },
		wordTemplates: emptyTemplates,
		pdfTemplates: emptyTemplates,
		plugins: { getAll: async () => ({ plugins: [] }), sync: jest.fn() },
	});
	Reflect.set(workspace, "_events", { emit: jest.fn() });
	return workspace;
};

const respondWith = (gesConfig: Record<string, unknown>) =>
	jest.spyOn(global, "fetch").mockResolvedValue(
		new Response(JSON.stringify({ name: "Workspace", modules: {}, ...gesConfig }), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		}),
	);

const resolveServices = (workspace: EnterpriseWorkspace) =>
	new SettingsResolver(envConfig, emptyAppStore).resolveServices(workspace);

describe("EnterpriseWorkspace services sync", () => {
	afterEach(() => jest.restoreAllMocks());

	test("resolves the services GES changed after the first migration and keeps the ones it does not state", async () => {
		const workspace = createWorkspace({
			name: "Workspace",
			enterprise: { gesUrl: "https://ges.example", lastUpdateDate: 0 },
			services: {
				gitProxy: { url: "https://ges.example/old-git-proxy" },
				diagramRenderer: { url: "https://ges.example/old-renderer" },
			},
			webEditorUrl: "https://ges.example/old-editor",
			settings: {
				services: {
					"git-proxy": { endpoint: "https://ges.example/old-git-proxy" },
					"diagram-renderer": { endpoint: "https://ges.example/old-renderer" },
					"web-editor": { endpoint: "https://ges.example/old-editor" },
					auth: { endpoint: "https://workspace.example/auth" },
				},
			},
		});
		respondWith({
			services: {
				gitProxy: { url: "https://ges.example/new-git-proxy" },
				diagramRenderer: { url: null },
			},
			webEditorUrl: "https://ges.example/new-editor",
		});

		await workspace.config(true);

		expect(resolveServices(workspace)).toMatchObject({
			"git-proxy": { endpoint: "https://ges.example/new-git-proxy" },
			"diagram-renderer": { endpoint: "https://env.example/diagram-renderer" },
			"web-editor": { endpoint: "https://ges.example/new-editor" },
			auth: { endpoint: "https://workspace.example/auth" },
		});
	});

	describe("a GES workspace with the user's own service addresses", () => {
		const gesServices = {
			services: {
				gitProxy: { url: null },
				auth: { url: "https://ges.example/auth" },
				diagramRenderer: { url: "https://ges.example/diagram-renderer" },
			},
			webEditorUrl: null,
		};
		const userServices = {
			"git-proxy": { endpoint: "https://user.example/git-proxy" },
			auth: { endpoint: "https://user.example/auth" },
			"diagram-renderer": { endpoint: "https://user.example/diagram-renderer" },
			"web-editor": { endpoint: "https://user.example/editor" },
		};
		const syncedWorkspace = () =>
			createWorkspace({
				name: "Workspace",
				enterprise: { gesUrl: "https://ges.example", lastUpdateDate: 0 },
				...gesServices,
				settings: { services: { ...userServices } },
			});

		test("keeps them through a sync in which GES changed nothing", async () => {
			const workspace = syncedWorkspace();
			respondWith(gesServices);

			await workspace.config(true);

			expect(resolveServices(workspace)).toMatchObject(userServices);
		});

		test("takes the address of the service GES changed and keeps the rest", async () => {
			const workspace = syncedWorkspace();
			respondWith({
				...gesServices,
				services: { ...gesServices.services, auth: { url: "https://ges.example/new-auth" } },
			});

			await workspace.config(true);

			expect(resolveServices(workspace)).toMatchObject({
				...userServices,
				auth: { endpoint: "https://ges.example/new-auth" },
			});
		});
	});
});
