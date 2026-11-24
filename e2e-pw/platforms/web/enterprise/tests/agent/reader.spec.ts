import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeAgentAccess } from "./agentAccess";

test.use({ role: "reader" });

describeAgentAccess("a reader", "reader", false);
