import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeSkillsAccess, describeToolsAccess } from "./permissions";

test.use({ role: "workspaceOwner" });

describeToolsAccess("the workspace owner", true);
describeSkillsAccess("the workspace owner", true);
