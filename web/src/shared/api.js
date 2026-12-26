// Talks to the server. When the site has no database yet, the same calls are answered by the demo backend inside the browser.
export class ApiError extends Error {
  constructor(message, status, code, data = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function overHttp(method, path, body) {
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(path === "/photo" ? 40000 : 15000)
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
  if (r.data.code === "no_database") {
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
