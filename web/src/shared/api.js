// Talks to the server. Until the site is set up, the same calls are answered by the demo backend inside the browser.
export class ApiError extends Error {
  constructor(message, status, code, data = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const BIG = ["/photo", "/vault", "/ride/duty-photo", "/shop/menu/import"]; // these carry pictures or long lists
async function overHttp(method, path, body) {
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(BIG.includes(path) ? 60000 : 15000)
    });
  } catch {
    throw new ApiError(
      navigator.onLine === false
        ? "You're offline. Check your connection."
        : "The connection is slow. Please try again.",
      0,
      "offline"
    );
  }
  const data = await res.json().catch(() => null);
  if (!data) throw new ApiError("The server didn't answer properly. Please try again.", res.status, "server");
  return { status: res.status, data };
}

let transport = overHttp;
let demo = null;
export const isDemo = () => !!demo;
async function switchToDemo() {
  demo ||= await import("../demo/backend.js").then(m => m.startDemo());
  transport = demo.call;
}

async function call(method, path, body) {
  let r = await transport(method, path, body);
  if (r.data.code === "not_set_up") {
    await switchToDemo();
    r = await transport(method, path, body);
  }
  if (r.status >= 400)
    throw new ApiError(
      r.data.error || "Something went wrong. Please try again.",
      r.status,
      r.data.code,
      r.data
    );
  return r.data;
}
export const api = {
  get: path => call("GET", path),
  post: (path, body = {}) => call("POST", path, body),
  del: path => call("DELETE", path, {})
};
/** Fetches a file the server makes, such as a spreadsheet of orders, and hands it to the browser to save. */
export async function saveFile(path) {
  let blob, name;
  if (demo) {
    const r = await demo.call("GET", path);
    if (r.status >= 400) throw new ApiError(r.data.error, r.status, r.data.code);
    blob = new Blob([r.file.body], { type: r.file.type });
    name = r.file.name;
  } else {
    const res = await fetch("/api" + path, { credentials: "same-origin" }).catch(() => null);
    if (!res) throw new ApiError("The connection is slow. Please try again.", 0, "offline");
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(data.error || "The file couldn't be made. Please try again.", res.status, data.code);
    }
    blob = await res.blob();
    name = /filename="?([^";]+)/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "agamani.csv";
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
/** Builds ?a=1&b=2, leaving out empty values. */
export const query = values => {
  const q = new URLSearchParams(
    Object.entries(values)
      .filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== false)
      .map(([k, v]) => [k, v === true ? "1" : String(v)])
  );
  return q.size ? "?" + q : "";
};
export const demoHelper = () => demo;
