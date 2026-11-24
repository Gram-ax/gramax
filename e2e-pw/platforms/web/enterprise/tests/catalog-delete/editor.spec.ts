import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeDeleteAccess } from "./deleteAccess";

test.use({ role: "editor" });

describeDeleteAccess("an editor", "editor", false);
