import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeDeleteAccess } from "./deleteAccess";

test.use({ role: "workspaceOwner" });

describeDeleteAccess("the workspace owner", "reader", true);
