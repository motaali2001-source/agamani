import { pushRoute } from "../help.js";
import { customerRoutes } from "./customers.js";
import { growthRoutes } from "./growth.js";
import { moneyRoutes } from "./money.js";
import { orderRoutes } from "./orders.js";
import { overviewRoutes } from "./overview.js";
import { reportRoutes } from "./reports.js";
import { riderRoutes } from "./riders.js";
import { settingRoutes } from "./settings.js";
import { shopRoutes } from "./shops.js";
import { supportRoutes } from "./support.js";
import { teamRoutes } from "./team.js";
// The owner's panel, one file for each part of the business. Every change that matters is written down with who made it.

export const adminRoutes = {
  ...overviewRoutes,
  ...orderRoutes,
  ...shopRoutes,
  ...riderRoutes,
  ...customerRoutes,
  ...moneyRoutes,
  ...growthRoutes,
  ...supportRoutes,
  ...reportRoutes,
  ...settingRoutes,
  ...teamRoutes,
  "POST /admin/push": pushRoute("admin", c => c.admin)
};
