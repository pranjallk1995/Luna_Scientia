import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, FileText, Paperclip, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { useDeleteFile, useFiles, useUploadFile, type EntryFile } from "../api";
import { request } from "../http";
import { messageOf } from "../lib";
import { fileSize, isNotebook, parseNotebook, type Output } from "../notebook";
import { ConfirmDialog } from "./ConfirmDialog";
import { Plot } from "./Plot";
import { useToast } from "./Toasts";

function CellOutput({ output, label }: { output: Output; label: string }) {
  if (output.kind === "plot") return <Plot figure={output.figure} still={output.still} label={label} />;
  if (output.kind === "image") return <img className="ls-nb-image" src={output.src} alt={label} loading="lazy" />;
  return <pre className={output.error ? "ls-nb-output ls-nb-error" : "ls-nb-output"}>{output.text}</pre>;
}

/** A notebook shown cell by cell as it was saved: its text, code, and what the code printed and drew. None of its code runs. */
function Notebook({ file }: { file: EntryFile }) {
  const { data: cells, error, isPending } = useQuery({
    queryKey: ["notebook", file.file_id, file.created_at],
    queryFn: async () => parseNotebook(await request<unknown>(`/api/files/${file.file_id}`)),
    staleTime: Infinity,
  });
  if (isPending) return <p className="ls-meta">Opening the notebook…</p>;
  if (error) return <p className="lv-alert lv-alert-error">{messageOf(error, "This notebook could not be opened.")}</p>;
  return (
    <div className="ls-notebook">
      {cells.map((cell, index) =>
        cell.kind === "markdown" ? (
          <div className="ls-nb-markdown" key={index}>
            <Markdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>,
                // A notebook's own pictures are its outputs; one its text points to elsewhere stays a link.
                img: ({ alt, src }) => <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noreferrer noopener">{alt || "Picture"}</a>,
                table: ({ children }) => <div className="ls-table"><table>{children}</table></div>,
              }}
            >
              {cell.text}
            </Markdown>
          </div>
        ) : (
          <div className="ls-nb-code" key={index}>
            {cell.source && (
              <div className="ls-nb-input">
                <span className="ls-nb-count" aria-hidden="true">[{cell.count ?? " "}]</span>
                <pre><code>{cell.source}</code></pre>
              </div>
            )}
            {cell.outputs.map((output, at) => (
              <CellOutput key={at} output={output} label={`Output of cell ${cell.count ?? index + 1}`} />
            ))}
          </div>
        ),
      )}
    </div>
  );
}

/** The files kept with an entry: shown (notebooks), downloaded, added and deleted. */
export function Files({ entryId }: { entryId: string }) {
  const { data } = useFiles(entryId);
  const upload = useUploadFile(entryId);
  const erase = useDeleteFile(entryId);
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<EntryFile | null>(null);
  const files = data?.files ?? [];

  const attach = async (chosen: FileList | null) => {
    for (const file of Array.from(chosen ?? [])) {
      try {
        await upload.mutateAsync(file);
        toast(`Kept ${file.name}`);
      } catch (failure) {
        toast(messageOf(failure, `${file.name} could not be kept.`));
      }
    }
    if (picker.current) picker.current.value = "";
  };

  return (
    <section className="ls-files" aria-label="Files">
      {files.length > 0 && <h2>Files</h2>}
      {files.map((file) => (
        <div className="ls-file" key={file.file_id}>
          <div className="ls-file-row">
            <FileText size={16} aria-hidden="true" />
            <span className="ls-file-name">{file.name}</span>
            <span className="ls-meta">{fileSize(file.size)}</span>
            <span className="ls-file-actions">
              {isNotebook(file.name) && (
                <button className="lv-button" type="button" aria-expanded={open === file.file_id} onClick={() => setOpen(open === file.file_id ? null : file.file_id)}>
                  <BookOpen size={15} />{open === file.file_id ? "Hide notebook" : "Show notebook"}
                </button>
              )}
              <a className="lv-icon-button" href={`/api/files/${file.file_id}?download=1`} download={file.name} aria-label={`Download ${file.name}`} title="Download"><Download size={16} /></a>
              <button className="lv-icon-button" type="button" aria-label={`Delete ${file.name}`} title="Delete" onClick={() => setDeleting(file)}><Trash2 size={16} /></button>
            </span>
          </div>
          {open === file.file_id && <Notebook file={file} />}
        </div>
      ))}
      <input ref={picker} type="file" multiple hidden onChange={(event) => void attach(event.target.files)} />
      <button className="lv-button ls-file-attach" type="button" disabled={upload.isPending} onClick={() => picker.current?.click()}>
        <Paperclip size={15} />{upload.isPending ? "Keeping…" : "Attach a file"}
      </button>
      {deleting && (
        <ConfirmDialog
          title="Delete file"
          message="Delete this file for good?"
          subject={deleting.name}
          action="Delete"
          icon={Trash2}
          run={async () => { await erase.mutateAsync(deleting.file_id); if (open === deleting.file_id) setOpen(null); }}
          onClose={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
