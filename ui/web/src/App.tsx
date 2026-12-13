import { BookOpen, Calculator as CalculatorIcon, Library as LibraryIcon, LogOut, NotebookPen, ScrollText } from "lucide-react";
import { useEffect, useState } from "react";

import { Brand, ForbiddenPage, SignInPage, UnreachablePage } from "./components/Gate";
import { Calculator } from "./components/Calculator";
import { emptyLibrary, Library } from "./components/Library";
import { Notes } from "./components/Notes";
import { Reader } from "./components/Reader";
import { entryInHash } from "./format";
import type { Kind } from "./api";
import { useSession } from "./http";
import { remember, remembered } from "./lib";

type Section = Kind | "all" | "notes" | "calculator";
const SECTION_KEY = "scientia-section";
const SECTIONS = [
  { id: "all", label: "All Entries", icon: LibraryIcon },
  { id: "chapter", label: "Chapters", icon: BookOpen },
  { id: "summary", label: "Summaries", icon: ScrollText },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "calculator", label: "Calculator", icon: CalculatorIcon },
] as const;
const SECTION_IDS = SECTIONS.map(({ id }) => id);

type Settings = { version: string };

function Workspace({ logoutUrl, settings }: { logoutUrl: string; settings: Settings }) {
  const [id, setId] = useState(() => entryInHash(location.hash));
  // Kept here, so coming back from an entry finds the same search.
  const [library, setLibrary] = useState(emptyLibrary);
  const [section, setSection] = useState<Section>(() => remembered(SECTION_KEY, SECTION_IDS, "all"));
  const choose = (next: Section) => {
    remember(SECTION_KEY, next);
    setSection(next);
    setLibrary((current) => ({ ...current, page: 0 }));
    location.hash = "#/";
  };
  useEffect(() => {
    const follow = () => setId(entryInHash(location.hash));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  return (
    <main className="lv-page">
      <div className="lv-header-row">
        <Brand />
        <div className="lv-header-actions">
          <a className="lv-button lv-sign-out" href={logoutUrl}>
            <LogOut size={16} />
            Sign out
          </a>
        </div>
      </div>
      <nav className="lv-nav" aria-label="Section">
        {SECTIONS.map(({ id: key, label, icon: Icon }) => (
          <button
            className={key === section ? "lv-nav-item lv-nav-active" : "lv-nav-item"}
            type="button"
            key={key}
            aria-label={label}
            aria-current={key === section ? "page" : undefined}
            onClick={() => choose(key)}
          >
            <Icon size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {id ? (
        <Reader key={id} id={id} />
      ) : section === "notes" ? (
        <Notes />
      ) : section === "calculator" ? (
        <Calculator />
      ) : (
        <Library kind={section === "all" ? "" : section} state={library} onChange={setLibrary} />
      )}
      <footer className="lv-footer">Luna Scientia{settings.version && ` · v${settings.version}`}</footer>
    </main>
  );
}

export function App() {
  const { data: session, error, refetch } = useSession<Settings>();

  if (error) return <UnreachablePage onRetry={() => refetch()} />;
  if (!session) return null;
  if (session.status === "signed_out") return <SignInPage url={session.login_url} />;
  if (session.status === "forbidden") return <ForbiddenPage email={session.email} logoutUrl={session.logout_url} />;
  return <Workspace logoutUrl={session.logout_url} settings={session.settings} />;
}
