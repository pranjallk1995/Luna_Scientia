import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import { SORTS, useEntries, useSearch, useTags, type Kind, type Sort } from "../api";
import { byEntry, KIND_NAMES, shortDate } from "../format";
import { messageOf, remember, remembered } from "../lib";
import { DrawPicture } from "./DrawPicture";
import { Pager } from "./Pager";
import { Tags } from "./Tags";

const PAGE = 20;
const SORT_KEY = "scientia-sort";
const TYPING_MS = 350;

export type LibraryState = { text: string; tag: string; page: number };
export const emptyLibrary: LibraryState = { text: "", tag: "", page: 0 };

type Props = { kind: Kind | ""; state: LibraryState; onChange: (state: LibraryState) => void };

const Cover = ({ url }: { url: string }) =>
  url ? <img className="ls-cover" src={url} alt="" loading="lazy" /> : <span className="ls-cover ls-no-cover" aria-hidden="true" />;

/** Search, and everything stored. */
export function Library({ kind, state, onChange }: Props) {
  const { text, tag, page } = state;
  const filters = { kind, tag };
  const [sort, setSort] = useState<Sort>(() => remembered(SORT_KEY, SORTS.map(({ id }) => id), "similarity"));
  const [query, setQuery] = useState(text.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const tags = useTags();
  const found = useSearch(query, filters);
  const list = useEntries(filters, sort, page * PAGE, query === "");
  const error = query ? found.error : list.error;
  const total = list.data?.total ?? 0;

  return (
    <>
      <div className="ls-tools">
        <div className="ls-search">
          <Search size={17} aria-hidden="true" />
          <input
            className="lv-input"
            type="search"
            aria-label="Search"
            placeholder="What did I learn about…"
            value={text}
            onChange={(event) => onChange({ ...state, text: event.target.value })}
          />
        </div>
        <select className="lv-select" aria-label="Topic" value={tag} onChange={(event) => onChange({ ...state, tag: event.target.value, page: 0 })}>
          <option value="">Every topic</option>
          {tags.data?.tags.map(({ tag: name, entries }) => (
            <option key={name} value={name}>{`${name} (${entries})`}</option>
          ))}
        </select>
        <select
          className="lv-select"
          aria-label="Sort by"
          value={sort}
          disabled={query !== ""}
          title={query ? "Search results are sorted by how well they match" : undefined}
          onChange={(event) => {
            const next = event.target.value as Sort;
            remember(SORT_KEY, next);
            setSort(next);
            onChange({ ...state, page: 0 });
          }}
        >
          {SORTS.map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
      </div>

      {error && <p className="lv-alert lv-alert-error">{messageOf(error, "Luna Scientia could not be reached.")}</p>}
      {query ? (
        <>
          {found.isLoading && <p className="lv-caption ls-count">Searching…</p>}
          {found.data?.matched_by.startsWith("words") && (
            <p className="lv-alert">The embedding model is busy, so these match your words only.</p>
          )}
          {found.data?.results.length === 0 && <p className="lv-alert">Nothing stored matches that.</p>}
          <ul className="ls-grid">
            {byEntry(found.data?.results ?? []).map((hits) => (
              <li className="ls-card-item" key={hits[0].entry_id}>
                <a className="ls-card" href={`#/entry/${hits[0].entry_id}`}>
                  <Cover url={hits[0].image_url} />
                  <h2>{hits[0].title}</h2>
                  {hits.map((hit, index) => (
                    <div className="ls-match" key={index}>
                      {hit.heading && <p className="ls-meta">{hit.heading}</p>}
                      <p className="ls-excerpt">{hit.passage}</p>
                    </div>
                  ))}
                  <p className="ls-meta ls-foot">{KIND_NAMES[hits[0].kind]} · {shortDate(hits[0].updated_at)}</p>
                </a>
                {!hits[0].image_url && <DrawPicture entryId={hits[0].entry_id} title={hits[0].title} hasPicture={false} onCover />}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          {list.data && total > 0 && <p className="lv-caption ls-count">{total === 1 ? "1 entry" : `${total} entries`}</p>}
          {list.data && total === 0 && (
            <p className="lv-alert">
              {kind || tag
                ? "Nothing stored matches these filters."
                : "Nothing stored yet. In a chat connected to Scientia, say “store this convo as a chapter”."}
            </p>
          )}
          <ul className="ls-grid">
            {list.data?.entries.map((entry) => (
              <li className="ls-card-item" key={entry.entry_id}>
                <a className="ls-card" href={`#/entry/${entry.entry_id}`}>
                  <Cover url={entry.image_url} />
                  <h2>{entry.title}</h2>
                  {entry.summary && <p className="ls-excerpt">{entry.summary}</p>}
                  <Tags tags={entry.tags} limit={3} />
                  <p className="ls-meta ls-foot">{KIND_NAMES[entry.kind]} · {shortDate(entry.updated_at)}</p>
                </a>
                {!entry.image_url && <DrawPicture entryId={entry.entry_id} title={entry.title} hasPicture={false} onCover />}
              </li>
            ))}
          </ul>
          <Pager page={page} count={Math.ceil(total / PAGE)} onChange={(next) => onChange({ ...state, page: next })} />
        </>
      )}
    </>
  );
}
