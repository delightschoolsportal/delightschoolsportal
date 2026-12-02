import { useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../firebase";
import { useAuth } from "../AuthContext";

export default function Login() {
  const { login, error } = useAuth();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try { await login(email.trim(), pw); }
    catch { setMsg("Email or password is incorrect."); }
    setBusy(false);
  }

  async function sendReset(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try { await sendPasswordResetEmail(auth, email.trim()); } catch { /* the same message is shown either way */ }
    setMsg("If that email has an account, a password reset link has been sent to it. Please check your inbox and spam folder.");
    setBusy(false);
  }

  return (
    <div className="login card">
      <h1>Delight Schools Portal</h1>
      <p style={{ color: "var(--muted)" }}>Centre for Academic Excellence</p>

      {!forgot && (
        <form onSubmit={submit}>
          <div className="field"><label htmlFor="e">Email</label>
            <input id="e" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div className="field"><label htmlFor="p">Password</label>
            <input id="p" type="password" required value={pw} onChange={e => setPw(e.target.value)} /></div>
          <button disabled={busy} style={{ width: "100%" }}>{busy ? "Signing in…" : "Sign in"}</button>
          {(msg || error) && <p className="err" role="alert">{msg || error}</p>}
          <p style={{ textAlign: "center" }}>
            <a href="#/login" onClick={e => { e.preventDefault(); setForgot(true); setMsg(""); }}>Forgot password?</a>
          </p>
        </form>
      )}

      {forgot && (
        <form onSubmit={sendReset}>
          <p>Type your email address and we will send you a link to choose a new password.</p>
          <div className="field"><label htmlFor="fe">Email</label>
            <input id="fe" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
          <button disabled={busy} style={{ width: "100%" }}>{busy ? "Sending…" : "Send reset link"}</button>
          {msg && <p role="status">{msg}</p>}
          <p style={{ textAlign: "center" }}>
            <a href="#/login" onClick={e => { e.preventDefault(); setForgot(false); setMsg(""); }}>Back to sign in</a>
          </p>
        </form>
      )}
    </div>
  );
}
