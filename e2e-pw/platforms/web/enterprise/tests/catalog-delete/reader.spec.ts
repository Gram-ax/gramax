import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeDeleteAccess } from "./deleteAccess";

test.use({ role: "reader" });

describeDeleteAccess("a reader", "reader", false);
