import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeSkillsAccess, describeToolsAccess } from "./permissions";

test.use({ role: "catalogOwner" });

describeToolsAccess("the owner of another catalog, a workspace editor too", true);
describeSkillsAccess("the owner of another catalog, a workspace editor too", true);
