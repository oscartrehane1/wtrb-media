"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { AssetChoice } from "./project-assets";
export function AssetPicker({ assets, selected, multiple, onApply, onClose }: {
  assets: AssetChoice[]; selected: string[]; multiple: boolean; onApply(ids: string[]): void; onClose(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState(selected);
  const [query, setQuery] = useState("");
  const [ratio, setRatio] = useState("all");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    const overflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  const orientation = (asset: AssetChoice) => !asset.width || !asset.height ? "unknown" : asset.width === asset.height ? "square" : asset.width > asset.height ? "landscape" : "vertical";
  const visible = assets.filter(asset => asset.displayName.toLowerCase().includes(query.toLowerCase()) && (ratio === "all" || orientation(asset) === ratio));
  return <dialog ref={dialog} className="studio-picker" onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="picker-title">
    <h2 id="picker-title">Choose media</h2><button type="button" onClick={onClose}>Cancel</button>
    <label>Search<input value={query} onChange={event => setQuery(event.target.value)} /></label>
    <label>Orientation<select value={ratio} onChange={event => setRatio(event.target.value)}>{["all", "landscape", "vertical", "square", "unknown"].map(value => <option key={value}>{value}</option>)}</select></label>
    <ul className="studio-media-grid">{visible.map(asset => <li key={asset.id}>
      <div className="studio-cover">{asset.kind === "image" ? <Image unoptimized src={"/studio/media/preview/" + asset.id} alt="" fill sizes="220px" /> : <span>▶ Video</span>}</div>
      <label><input type="checkbox" checked={ids.includes(asset.id)} onChange={event => setIds(event.target.checked ? [...(multiple ? ids : []), asset.id] : ids.filter(id => id !== asset.id))} />{asset.displayName} · {orientation(asset)} {asset.width ? `· ${asset.width} × ${asset.height}` : ""}</label></li>)}</ul>
    {!visible.length && <p>No matching assets.</p>}
    <button type="button" onClick={() => { onApply(ids); onClose(); }}>Use selected assets</button>
  </dialog>;
}
