import "@fontsource-variable/anek-latin/wdth.css";
import "./pages.css";
// Fills in the business details the owner has saved, so the policies always show the current ones.

const box = document.getElementById("who");
if (box)
  fetch("/api/boot")
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      if (!data) return;
      const { brand } = data.settings;
      const values = {
        name: brand.legalName || brand.name,
        address: brand.address,
        phone: brand.supportPhone,
        email: brand.supportEmail,
        fssai: brand.fssai,
        gstin: brand.gstin
      };
      for (const el of box.querySelectorAll("[data-fill]")) {
        const value = values[el.dataset.fill];
        if (!value) continue;
        el.textContent = value;
        const row = el.closest("div");
        if (row) row.hidden = false;
      }
      if (box.querySelector("dl div:not([hidden])")) box.querySelector("[data-empty]").remove();
    })
    .catch(() => {});
