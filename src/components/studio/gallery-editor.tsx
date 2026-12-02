"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AssetPicker } from "./asset-picker";
import type { AssetChoice } from "./project-assets";
import type { Gallery } from "@/lib/studio-galleries";
export function GalleryEditor({ assets, initial, revision = "" }: { assets: AssetChoice[]; initial?: Gallery; revision?: string }) {
  const router = useRouter();
  const [g, setG] = useState<Gallery>(initial ?? { title: "", slug: "", description: "", status: "draft", cover: "", photos: [] });
  const [picker, setPicker] = useState(false), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  function reorder(id: string, index: number) {
    const photos = [...g.photos], from = photos.findIndex(p => p.id === id);
    if (from < 0 || index < 0 || index >= photos.length) return;
    photos.splice(index, 0, photos.splice(from, 1)[0]); setG({ ...g, photos });
  }
  return <form className="studio-editor studio-section" onSubmit={async event => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/studio/photography/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gallery: g, revision, originalSlug: initial?.slug }) });
      const data = await response.json();
      if (!response.ok) { setMessage(data.error); return; }
      router.push("/studio/photography?edit=" + data.slug + "&saved=1"); router.refresh();
    } catch { setMessage("Gallery could not be saved. Retry when storage is available."); } finally { setBusy(false); }
  }}>
    <label>Title<input required maxLength={120} value={g.title} onChange={e => setG({ ...g, title: e.target.value })} /></label>
    <label>Slug<input required readOnly={Boolean(revision)} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={64} value={g.slug} onChange={e => setG({ ...g, slug: e.target.value })} /></label>
    {revision && <p>Saved slug is stable; renaming storage objects is not enabled.</p>}
    <label>Description<textarea maxLength={2000} value={g.description} onChange={e => setG({ ...g, description: e.target.value })} /></label>
    <label>Status<select value={g.status} onChange={e => setG({ ...g, status: e.target.value as Gallery["status"] })}><option value="draft">Draft</option><option value="ready">Ready to publish — private</option></select></label>
    <button type="button" className="studio-action" onClick={() => setPicker(true)}>Choose photographs</button>
    {!g.photos.length && <p>No photographs attached.</p>}
    <ul className="studio-media-grid">{g.photos.map((photo, index) => <li key={photo.id} draggable onDragStart={() => setDrag(photo.id)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (drag) reorder(drag, index); setDrag(null); }}>
      <Image unoptimized src={"/studio/media/preview/" + photo.id} width={220} height={140} alt={photo.alt} />
      <h3>{assets.find(asset => asset.id === photo.id)?.displayName ?? "Unavailable photograph"}</h3>
      <button type="button" className="studio-action" aria-pressed={g.cover === photo.id} onClick={() => setG({ ...g, cover: g.cover === photo.id ? "" : photo.id })}>{g.cover === photo.id ? "Cover · clear" : "Set as cover"}</button>
      {(["caption", "alt"] as const).map(field => <label key={field}>{field === "alt" ? "Alt text (required for Ready)" : "Caption"}<input maxLength={field === "alt" ? 240 : 400} value={photo[field]} onChange={e => setG({ ...g, photos: g.photos.map(p => p.id === photo.id ? { ...p, [field]: e.target.value } : p) })} /></label>)}
      <button type="button" disabled={!index} onClick={() => reorder(photo.id, index - 1)}>Earlier</button>
      <button type="button" disabled={index === g.photos.length - 1} onClick={() => reorder(photo.id, index + 1)}>Later</button>
      <button type="button" onClick={() => setG({ ...g, cover: g.cover === photo.id ? "" : g.cover, photos: g.photos.filter(p => p.id !== photo.id) })}>Remove photograph</button>
    </li>)}</ul>
    <p role="status">{message}</p><button className="button button--light" disabled={busy}>{busy ? "Saving…" : "Save Gallery"}</button>
    {initial && <a className="studio-action" href={"/studio/photography/preview/" + initial.slug}>Preview saved gallery</a>}
    {picker && <AssetPicker assets={assets.filter(a => a.kind === "image")} selected={g.photos.map(p => p.id)} multiple onClose={() => setPicker(false)} onApply={ids => setG({ ...g, cover: ids.includes(g.cover) ? g.cover : "", photos: ids.map(id => g.photos.find(p => p.id === id) ?? { id, caption: "", alt: "" }) })} />}
  </form>;
}
