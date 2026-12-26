import { respond } from "../lib/node/http.js";
// One function answers every /api address, so it stays warm for customers, restaurants, riders and the owner alike.
export default { fetch: request => respond(request) };
export const config = { maxDuration: 30 };
