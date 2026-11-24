import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeAgentAccess } from "./agentAccess";

test.use({ role: "editor" });

describeAgentAccess("an editor", "editor", true);
