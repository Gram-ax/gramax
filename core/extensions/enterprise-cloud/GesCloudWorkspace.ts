import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { Workspace } from "../workspace/Workspace";

const STATUS_TIMEOUT_MS = 5_000;

export class GesCloudWorkspace extends Workspace {
	async isGitServerUnderMaintenance(): Promise<boolean> {
		const { url } = (await this.config()).enterpriseCloud;
		try {
			const status = await new GesCloudApi(url).getStatus(AbortSignal.timeout(STATUS_TIMEOUT_MS));
			return status.gitMaintenance;
		} catch (error) {
			addEvent("maintenance-status-failed", Level.Important, { error: String(error) });
			return false;
		}
	}
}
