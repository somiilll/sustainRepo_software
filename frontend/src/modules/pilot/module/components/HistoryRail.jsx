/** Past questions, beside the chat: rename, pin, download the evidence pack, delete. Administrators can also see and restore deleted chats. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FileDown, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pencil, Pin, PinOff, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { api, downloadFile } from "../api";
import { Modal } from "../../ui";
const DAY = 86_400_000;
function groupOf(iso) {
    const d = new Date(iso);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const age = start.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (age <= 0)
        return "Today";
    if (age <= DAY)
        return "Yesterday";
    if (age <= 7 * DAY)
        return "Last 7 days";
    return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}
export function HistoryRail({ activeId, onNew, onDeleted }) {
    const qc = useQueryClient();
    const [open, setOpen] = useState(true);
    const [find, setFind] = useState("");
    const [showDeleted, setShowDeleted] = useState(false);
    const [editing, setEditing] = useState(null);
    const [draft, setDraft] = useState("");
    const [menu, setMenu] = useState(null);
    const [toDelete, setToDelete] = useState(null);
    const rail = useRef(null);
    const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/me") });
    const isAdmin = me.data?.role === "admin";
    const rows = useQuery({ queryKey: ["answers", showDeleted], queryFn: () => api.get(`/answers${showDeleted ? "?deleted=true" : ""}`) });
    const refresh = () => qc.invalidateQueries({ queryKey: ["answers"] });
    const edit = useMutation({
        mutationFn: (v) => api.patch(`/answers/${v.id}`, { title: v.title, pinned: v.pinned }),
        onSuccess: () => { setEditing(null); refresh(); },
    });
    const remove = useMutation({ mutationFn: (id) => api.del(`/answers/${id}`), onSuccess: (_r, id) => { setToDelete(null); onDeleted(id); refresh(); } });
    const restore = useMutation({ mutationFn: (id) => api.post(`/answers/${id}/restore`), onSuccess: refresh });
    const pack = useMutation({ mutationFn: (id) => downloadFile(`/answers/${id}/evidence.pdf`, `evidence-pack-${id}.pdf`) });
    useEffect(() => {
        if (!menu)
            return;
        const close = (e) => { if (!e.target.closest("[data-menu]"))
            setMenu(null); };
        const esc = (e) => e.key === "Escape" && setMenu(null);
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", esc);
        return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
    }, [menu]);
    const { pinned, groups } = useMemo(() => {
        const q = find.trim().toLowerCase();
        const list = (rows.data ?? []).filter((r) => !q || r.question.toLowerCase().includes(q) || (r.title ?? "").toLowerCase().includes(q));
        const pinned = showDeleted ? [] : list.filter((r) => r.pinned);
        const out = [];
        for (const r of list.filter((x) => showDeleted || !x.pinned)) {
            const g = groupOf(showDeleted && r.deleted_at ? r.deleted_at : r.created_at);
            const last = out[out.length - 1];
            if (last && last[0] === g)
                last[1].push(r);
            else
                out.push([g, [r]]);
        }
        return { pinned, groups: out };
    }, [rows.data, find, showDeleted]);
    const save = (e) => { e.preventDefault(); if (editing && draft.trim())
        edit.mutate({ id: editing, title: draft.trim() }); };
    if (!open) {
        return (<div className="flex w-12 shrink-0 flex-col items-center gap-2 border-r border-line bg-white py-3">
        <button className="rounded p-2 text-ink-soft hover:bg-gray-100" onClick={() => setOpen(true)} title="Show history" aria-label="Show history"><PanelLeftOpen size={18}/></button>
        <button className="rounded p-2 text-ink-soft hover:bg-gray-100" onClick={onNew} title="New question" aria-label="New question"><Plus size={18}/></button>
      </div>);
    }
    const Item = ({ r }) => editing === r.id ? (<form onSubmit={save} className="px-1.5 py-1">
      <input autoFocus className="input py-1.5 text-[13px]" value={draft} maxLength={120} aria-label="Chat name" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} onBlur={() => { if (!edit.isPending)
        setEditing(null); }}/>
      <span className="mt-1 block px-0.5 text-[11px] text-ink-soft">{edit.error ? "Could not rename." : "Enter to save, Esc to cancel"}</span>
    </form>) : (<div className="group relative" data-menu>
      <Link to={`/pilot/a/${r.id}`} title={`${r.title ?? r.question}\nAsked: ${r.question}\n${r.created_by}`} className={`block rounded-lg py-2 pl-2.5 pr-8 text-[13px] leading-snug transition ${activeId === r.id ? "bg-mint font-medium text-brand" : "text-ink hover:bg-gray-50"}`}>
        <span className="flex items-start gap-1.5">{r.pinned && <Pin size={11} className="mt-1 shrink-0 text-ink-soft"/>}<span className="line-clamp-2">{r.title ?? r.question}</span></span>
        <span className="mt-0.5 block text-[11px] font-normal text-ink-soft">
          {new Date(r.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {r.created_by.split("@")[0]}
          {r.deleted_at && ` · deleted by ${(r.deleted_by ?? "").split("@")[0]}`}
        </span>
      </Link>
      {showDeleted ? (<button type="button" title="Restore" aria-label="Restore chat" onClick={() => restore.mutate(r.id)} className="absolute right-1.5 top-1.5 rounded p-1.5 text-ink-soft hover:bg-white hover:text-ink"><RotateCcw size={13}/></button>) : (<>
          <button type="button" aria-label="Chat options" aria-haspopup="menu" aria-expanded={menu === r.id} title="Options" onClick={() => setMenu(menu === r.id ? null : r.id)} className={`absolute right-1.5 top-1.5 rounded p-1.5 text-ink-soft hover:bg-white hover:text-ink group-focus-within:block group-hover:block ${menu === r.id ? "block bg-white" : "hidden"}`}>
            <MoreHorizontal size={14}/>
          </button>
          {menu === r.id && (<div role="menu" className="absolute right-1 top-8 z-30 w-[190px] overflow-hidden rounded-xl border border-line bg-white py-1 text-[13px] shadow-xl">
              <MenuBtn icon={<Pencil size={13}/>} onClick={() => { setMenu(null); setEditing(r.id); setDraft(r.title ?? r.question); }}>Rename</MenuBtn>
              <MenuBtn icon={r.pinned ? <PinOff size={13}/> : <Pin size={13}/>} onClick={() => { setMenu(null); edit.mutate({ id: r.id, pinned: !r.pinned }); }}>{r.pinned ? "Unpin" : "Pin to top"}</MenuBtn>
              <MenuBtn icon={<FileDown size={13}/>} onClick={() => { setMenu(null); pack.mutate(r.id); }}>Evidence pack (PDF)</MenuBtn>
              <div className="my-1 border-t border-line"/>
              <MenuBtn icon={<Trash2 size={13}/>} danger onClick={() => { setMenu(null); setToDelete(r); }}>Delete</MenuBtn>
            </div>)}
        </>)}
    </div>);
    return (<aside ref={rail} className="flex h-full max-h-screen min-h-0 w-[260px] shrink-0 flex-col self-start overflow-hidden border-r border-line bg-white" aria-label="History">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <span className="text-[13px] font-semibold text-ink">{showDeleted ? "Deleted chats" : "History"}</span>
        <button className="rounded p-1.5 text-ink-soft hover:bg-gray-100" onClick={() => setOpen(false)} title="Hide history" aria-label="Hide history"><PanelLeftClose size={16}/></button>
      </div>
      <div className="space-y-2 px-3 pb-2">
        <button className="btn-outline w-full justify-center" onClick={onNew}><Plus size={14}/> New question</button>
        <label className="relative block">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft"/>
          <input className="input py-1.5 pl-8 text-[13px]" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search questions" aria-label="Search questions"/>
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" data-testid="history-list">
        {rows.isLoading && <div className="px-3 py-4 text-[12.5px] text-ink-soft">Loading…</div>}
        {!rows.isLoading && !pinned.length && !groups.length && (<div className="px-3 py-4 text-[12.5px] text-ink-soft">{find ? "No question matches." : showDeleted ? "No deleted chats." : "Questions you ask appear here, with their sources, for audit."}</div>)}
        {pinned.length > 0 && (<div className="mt-2">
            <div className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Pinned</div>
            {pinned.map((r) => <Item key={r.id} r={r}/>)}
          </div>)}
        {groups.map(([g, list]) => (<div key={g} className="mt-2">
            <div className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">{g}</div>
            {list.map((r) => <Item key={r.id} r={r}/>)}
          </div>))}
      </div>
      {isAdmin && (<div className="border-t border-line px-3 py-2">
          <button type="button" onClick={() => setShowDeleted(!showDeleted)} aria-pressed={showDeleted} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition ${showDeleted ? "bg-amber-50 text-amber-800" : "text-ink-soft hover:bg-gray-50"}`}>
            <Trash2 size={13}/> {showDeleted ? "Back to history" : "Deleted chats"}
          </button>
        </div>)}
      {toDelete && (<Modal title="Delete this chat?" onClose={() => setToDelete(null)} wide={false}>
          <div className="card p-5 text-sm">
            <p className="font-medium text-ink">{toDelete.title ?? toDelete.question}</p>
            <p className="mt-2 text-ink-soft">It disappears from your history. Your administrator can still see it, because answers are kept as audit evidence, and can restore it.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-outline" onClick={() => setToDelete(null)}>Cancel</button>
              <button className="btn rounded-full bg-red-600 px-5 text-white hover:bg-red-700" disabled={remove.isPending} onClick={() => remove.mutate(toDelete.id)}>Delete chat</button>
            </div>
          </div>
        </Modal>)}
    </aside>);
}
function MenuBtn({ icon, children, onClick, danger }) {
    return (<button type="button" role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-gray-50 ${danger ? "text-red-600" : "text-ink"}`}>
      <span className={danger ? "" : "text-ink-soft"}>{icon}</span>{children}
    </button>);
}
