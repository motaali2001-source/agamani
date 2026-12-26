import { helpRoutes, pushRoute } from "../help.js";
import { me } from "./access.js";
import { accountRoutes } from "./account.js";
import { dutyRoutes } from "./duty.js";
import { moneyRoutes } from "./money.js";
import { tripRoutes } from "./trip.js";
// Everything the rider app can ask for.

export const riderRoutes = {
  ...accountRoutes,
  ...dutyRoutes,
  ...tripRoutes,
  ...moneyRoutes,
  "POST /ride/push": pushRoute("rider", me),
  ...helpRoutes("rider", "/ride", me)
};
