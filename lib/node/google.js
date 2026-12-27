// Signing in with Google. The customer goes to Google's own page and comes back with a code that works once; this server
// swaps it for who they are. Google's scripts never run on our pages, and it switches itself on when both keys are there.
const trim = v => String(v || "").trim();
const inside = token =>
  JSON.parse(Buffer.from(String(token).split(".")[1] || "", "base64url").toString("utf8"));

export function google(env = process.env) {
  const id = trim(env.GOOGLE_CLIENT_ID),
    secret = trim(env.GOOGLE_CLIENT_SECRET),
    swap = trim(env.GOOGLE_TOKEN_URL) || "https://oauth2.googleapis.com/token"; // only the tests change this
  return {
    ready: !!(id && secret),
    /** Google's page for choosing an account. `back` has to be on the list of addresses given to Google. */
    page: ({ back, state, nonce }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: id,
        redirect_uri: back,
        response_type: "code",
        scope: "openid email profile",
        prompt: "select_account",
        state,
        nonce
      })}`,
    /** { email, name } of the person who came back. The email is empty if Google hasn't confirmed it is theirs. */
    async who({ code, back, nonce }) {
      const r = await fetch(swap, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: id,
          client_secret: secret,
          redirect_uri: back,
          grant_type: "authorization_code"
        }),
        signal: AbortSignal.timeout(9000)
      });
      if (!r.ok) throw new Error(`Google answered ${r.status}`);
      // It came straight from Google over a safe connection, so what is left to check is that it is meant for us, now.
      const me = inside((await r.json()).id_token),
        ours = me.aud === id && /^(https:\/\/)?accounts\.google\.com$/.test(me.iss) && me.nonce === nonce;
      if (!ours || !(me.exp * 1000 > Date.now()))
        throw new Error("Google's answer wasn't meant for this visit");
      return {
        email: String(me.email_verified) === "true" ? String(me.email || "") : "",
        name: String(me.given_name || me.name || "")
      };
    }
  };
}
