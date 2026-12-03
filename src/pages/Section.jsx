import { useState } from "react";

// A box that opens and closes when you click its bar.
// Its content only loads the first time it is opened, and keeps what you typed after that.
export default function Section({ title, subtitle, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const [opened, setOpened] = useState(defaultOpen);

  function toggle() {
    setOpen(!open);
    setOpened(true);
  }

  return (
    <div className="card" style={{ padding: 0 }}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        style={{
          width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
          background: "transparent", color: "var(--ink)", border: "none", borderRadius: 10,
          padding: "14px 16px", textAlign: "left", fontSize: "1.05rem", fontWeight: 700, cursor: "pointer"
        }}
      >
        <span>
          {title}
          {subtitle ? <small style={{ display: "block", fontWeight: 400, color: "var(--muted)" }}>{subtitle}</small> : null}
        </span>
        <span aria-hidden="true" style={{ fontSize: "1.4rem", lineHeight: 1 }}>{open ? "−" : "+"}</span>
      </button>
      {opened && <div style={{ padding: "0 12px 12px", display: open ? "block" : "none" }}>{children}</div>}
    </div>
  );
}
