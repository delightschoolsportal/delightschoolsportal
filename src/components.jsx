import { BRANCHES, ROLE_TITLES } from "./branches";
import { useAuth } from "./AuthContext";

export function BranchBadge({ branchId }) {
  const b = BRANCHES[branchId];
  if (!b) return <span className="badge"><b>ALL</b>All branches</span>;
  return <span className="badge"><b>{branchId}</b>{b.name}</span>;
}

// School logo(s): one section for a branch, both when viewing the whole school
function Logos({ branchId }) {
  const sections = BRANCHES[branchId] ? [BRANCHES[branchId].section] : ["primary", "secondary"];
  return (
    <>
      {sections.map(s => (
        <img
          key={s}
          src={"./logo-" + s + ".png"}
          alt={s === "primary" ? "Delight Academy logo" : "Delight Secondary logo"}
          onError={e => { e.currentTarget.style.display = "none"; }}
          style={{ height: 40, width: "auto", background: "#fff", borderRadius: 8, padding: 3 }}
        />
      ))}
    </>
  );
}

export function Shell({ branchId, children }) {
  const { profile, logout } = useAuth();
  return (
    <>
      <header className="shell">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Logos branchId={branchId} />
          <div>
            <h1>Delight Schools Portal</h1>
            <small>{ROLE_TITLES[profile.role]} · {profile.fullName}</small>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {children}<button className="ghost" onClick={logout}>Sign out</button>
        </div>
      </header>
      <div className="wrap" style={{ paddingBottom: 0 }}><BranchBadge branchId={branchId} /></div>
    </>
  );
}
