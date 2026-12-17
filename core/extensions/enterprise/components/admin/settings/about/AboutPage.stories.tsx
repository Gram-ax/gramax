import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import { AdminNavigationProvider } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { AdminHeaderOutlet } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import { GesError } from "@ext/enterprise/errors/GesError";
import type { ComponentHealth, SystemStatus } from "@ext/enterprise/types/SystemStatus";
import type { Meta, StoryObj } from "@storybook/react-vite";
import AboutPage from "./AboutPage";

const components: ComponentHealth[] = [
	{ id: "git", status: "healthy" },
	{ id: "database", status: "healthy" },
	{ id: "ai", status: "unhealthy" },
	{ id: "renderer", status: "disabled" },
	{ id: "portal", status: "healthy" },
	{ id: "smtp", status: "disabled" },
].map((component) => ({ ...component, checkedAt: new Date(Date.now() - 120_000).toISOString() })) as ComponentHealth[];

const meta = {
	title: "core/extensions/enterprise/admin/AboutPage",
	component: AboutPage,
	parameters: {
		layout: "fullscreen",
		about: { status: "degraded", components, warnings: [], staleAfterMs: 15 * 60_000 } satisfies SystemStatus,
	},
	decorators: [
		(Story, context) => {
			const value = {
				gesUrl: "https://ges.example.com",
				getSystemStatus: async () => {
					if (context.parameters.loadError) throw new GesError("offline");
					return context.parameters.about;
				},
				getLicenseInfo: async () => ({
					isValid: !context.parameters.invalidLicense,
					expirationDate: "2026-11-30",
					editorCount: 100,
					occupiedEditors: 42,
				}),
			} as SettingsContextType;
			return (
				<AdminHeaderProvider>
					<AdminNavigationProvider>
						<SettingsContext.Provider value={value}>
							<main className="mx-auto max-w-5xl space-y-6 p-6">
								<AdminHeaderOutlet />
								<Story />
							</main>
						</SettingsContext.Provider>
					</AdminNavigationProvider>
				</AdminHeaderProvider>
			);
		},
	],
} satisfies Meta<typeof AboutPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Components: Story = {};
export const SmtpConfigured: Story = {
	parameters: {
		about: {
			status: "degraded",
			components: components.map((component) =>
				component.id === "smtp" ? { ...component, status: "healthy" } : component,
			),
			warnings: [],
			staleAfterMs: 15 * 60_000,
		} satisfies SystemStatus,
	},
};
export const LicenseProblem: Story = {
	parameters: { about: { status: "unhealthy", components, warnings: ["license"] }, invalidLicense: true },
};
export const LoadingError: Story = { parameters: { loadError: true } };
export const PendingAndStale: Story = {
	parameters: {
		about: {
			status: "degraded",
			components: components.map((c) => ({
				...c,
				status: c.id === "ai" ? "initializing" : c.id === "git" ? "stale" : c.status,
			})),
			warnings: [],
		},
	},
};
