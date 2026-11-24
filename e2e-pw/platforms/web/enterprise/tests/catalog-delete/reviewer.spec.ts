import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeDeleteAccess } from "./deleteAccess";

test.use({ role: "reviewer" });

describeDeleteAccess("a reviewer", "reviewer", false);
