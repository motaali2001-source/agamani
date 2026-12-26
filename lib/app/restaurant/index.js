import { helpRoutes, pushRoute } from "../help.js";
import { me, shop } from "./access.js";
import { menuRoutes } from "./menu.js";
import { numberRoutes } from "./numbers.js";
import { offerRoutes } from "./offers.js";
import { orderRoutes } from "./orders.js";
import { profileRoutes } from "./profile.js";
import { staffRoutes } from "./staff.js";
import { boot } from "./view.js";
// Everything the restaurant app can ask for.

export const restaurantRoutes = {
  "GET /shop/boot": shop(boot),
  ...profileRoutes,
  ...orderRoutes,
  ...menuRoutes,
  ...numberRoutes,
  ...offerRoutes,
  ...staffRoutes,
  "POST /shop/push": pushRoute("resto", me),
  ...helpRoutes("resto", "/shop", me)
};
