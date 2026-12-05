import { ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Back, Bell, Camera, Chat, HomeIcon, Star } from "./Icons";
import { useLang } from "../lang";

export type Theme = "navy" | "azure" | "purple" | "teal" | "slate" | "gold";

export function Screen({ theme, children, nav = false }: { theme: Theme; children: ReactNode; nav?: boolean }) {
  useEffect(() => {
    // Match the phone's status bar to the section colour.
    const colors: Record<Theme, string> = { navy: "#D9E4FA", azure: "#D6E8FC", purple: "#E6DEFC", teal: "#D2F0EB", slate: "#E1E5EC", gold: "#FBE5C4" };
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors[theme]);
  }, [theme]);
  return <main className={`screen theme-${theme} ${nav ? "" : "no-nav"}`}>{children}</main>;
}

export function BackHeader({ caption, title, right, to }: { caption?: string; title: string; right?: ReactNode; to?: string }) {
  const nav = useNavigate();
  return (
    <header className="header">
      <button className="round-btn" aria-label="Back" onClick={() => (to ? nav(to) : history.length > 1 ? nav(-1) : nav("/"))}>
        <Back />
      </button>
      <div className="titles">
        {caption && <div className="caption">{caption}</div>}
        <h1 className="title">{title}</h1>
      </div>
      {right}
    </header>
  );
}

export function LogoHeader({ title, points, unread, staff }: { title: string; points?: number; unread?: number; staff?: boolean }) {
  return (
    <header className="header">
      <span className="logo">
        <svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 2 V14 M2 8 H14" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>
      </span>
      <div className="titles"><h1 className="title">{title}</h1></div>
      {staff ? (
        <span className="badge-staff">STAFF VIEW</span>
      ) : (
        <>
          {points !== undefined && (
            <Link to="/rewards" className="chip" aria-label={`${points} points`}><Star />{points}</Link>
          )}
          <Link to="/messages" className="round-btn" aria-label="Messages" style={{ position: "relative" }}>
            <Bell />
            {!!unread && <span className="dot" />}
          </Link>
        </>
      )}
    </header>
  );
}

export function Nav({ unread = 0 }: { unread?: number }) {
  const { pathname } = useLocation();
  const [, t] = useLang();
  const on = (p: string) => (pathname === p ? "active" : "");
  return (
    <nav className="nav theme-navy">
      <Link to="/" className={on("/")}>
        <HomeIcon filled={pathname === "/"} color={pathname === "/" ? "#111" : "#6B6B72"} />
        {t("Home")}
      </Link>
      <Link to="/scan" className={on("/scan")} aria-label="Scan a label">
        <span className="scan-btn"><Camera /></span>
        <b style={{ color: "#111" }}>{t("Scan")}</b>
      </Link>
      <Link to="/messages" className={on("/messages")}>
        <span style={{ position: "relative" }}>
          <Chat size={28} color={pathname === "/messages" ? "#111" : "#6B6B72"} />
          {!!unread && <span className="count">{unread}</span>}
        </span>
        {t("Care team")}
      </Link>
    </nav>
  );
}

/** Calls fn now and then every `ms` while the page is open. */
export function usePoll(fn: () => void, ms: number, deps: unknown[] = []) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    ref.current();
    const id = setInterval(() => document.visibilityState === "visible" && ref.current(), ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2200);
    return () => clearTimeout(t);
  }, [onDone]);
  return <div className="toast" role="status">{text}</div>;
}

export function useToast() {
  const [text, setText] = useState<string | null>(null);
  return { toast: text ? <Toast text={text} onDone={() => setText(null)} /> : null, show: setText };
}

/** Overlapping initials of the care team, e.g. for "My care team". */
export function TeamAvatars({ names, size = 40 }: { names: string[]; size?: number }) {
  const ini = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const colors = ["#D2F0EB", "#E0E7FF", "#FEF3C7"];
  return (
    <span style={{ display: "inline-flex", flex: "none" }} aria-hidden>
      {names.slice(0, 3).map((n, i) => (
        <span key={n} className="avatar" style={{ width: size, height: size, fontSize: size * 0.36, color: "#111", background: colors[i % 3], border: "2.5px solid #fff", marginLeft: i ? -size * 0.3 : 0 }}>{ini(n)}</span>
      ))}
    </span>
  );
}
