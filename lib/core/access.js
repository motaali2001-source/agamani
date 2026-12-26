// Who may open what. The owner may do everything. Everyone else gets the parts that belong to their job.

/* ---------- the owner's panel ---------- */
export const AREAS = {
  orders: ["Orders", "See, change, cancel and refund orders"],
  shops: ["Restaurants", "Approve and manage restaurants"],
  riders: ["Riders", "Check papers, approve and manage riders"],
  customers: ["Customers", "Look up customers and give credit"],
  money: ["Money", "Payouts, rider cash and refunds that failed"],
  growth: ["Growth", "Home screen banners, offers and messages to people"],
  support: ["Help", "Answer messages and look after reviews"],
  reports: ["Reports", "Sales figures and downloads"],
  settings: ["Settings", "Fees, limits and how the platform works"]
};
export const ALL_AREAS = Object.keys(AREAS);
export const TEAM = {
  manager: { name: "Manager", text: "Everything except settings and the team", areas: without("settings") },
  support: { name: "Support", text: "Orders, customers and help", areas: ["orders", "customers", "support"] },
  verifier: { name: "Onboarding", text: "Restaurants, riders and their papers", areas: ["shops", "riders"] },
  finance: { name: "Finance", text: "Payouts, cash and reports", areas: ["money", "reports"] },
  marketing: {
    name: "Marketing",
    text: "Banners, offers, messages and reports",
    areas: ["growth", "reports"]
  }
};
function without(...gone) {
  return Object.keys(AREAS).filter(a => !gone.includes(a));
}
/** The areas a team member may open: the ones picked for them, or their role's usual ones. */
export const areasOf = m => {
  const own = m.data?.areas;
  return (own?.length ? own : TEAM[m.role]?.areas || []).filter(a => AREAS[a]);
};

/* ---------- a restaurant's own people ---------- */
export const DUTIES = ["orders", "stock", "menu", "shop", "offers", "numbers", "money", "staff"];
export const JOBS = {
  owner: { name: "Owner", text: "Everything", can: DUTIES },
  manager: {
    name: "Manager",
    text: "Everything except payouts, bank details and staff",
    can: ["orders", "stock", "menu", "shop", "offers", "numbers"]
  },
  kitchen: { name: "Kitchen", text: "Orders, and switching dishes on and off", can: ["orders", "stock"] }
};
export const canDo = (job, duty) => !duty || !!JOBS[job]?.can.includes(duty);
