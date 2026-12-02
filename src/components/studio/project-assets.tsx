"use client";
import { useState } from "react";
import Image from "next/image";
import { AssetPicker } from "./asset-picker";
import { assetRolesList, assetRoles, attachedVideos, type AssetReferences } from "@/lib/studio-assets";

export type AssetChoice = { id: string; filename: string; displayName: string; kind: string; width?: number; height?: number };
export function ProjectAssets({ assets, initial, primary, photoDetails }: { assets: AssetChoice[]; initial?: AssetReferences; primary?: string; photoDetails?: Record<string, { caption: string; alt: string }> }) {
  const [refs, setRefs] = useState<AssetReferences>(initial ?? {});
  const [chosen, setChosen] = useState(primary ?? "");
  const [picker, setPicker] = useState<keyof AssetReferences | null>(null);
  const [drag, setDrag] = useState<{ role: keyof AssetReferences; id: string } | null>(null);
  const videos = attachedVideos(refs);
  const change = (role: keyof AssetReferences, ids: string[]) => {
    const next = { ...refs, [role]: ids };
    setRefs(next);
    if (!attachedVideos(next).includes(chosen)) setChosen("");
  };
  function move(role: keyof AssetReferences, id: string, target: number) {
    const ids = [...refs[role] ?? []], index = ids.indexOf(id);
    if (index < 0 || target < 0 || target >= ids.length) return;
    ids.splice(index, 1); ids.splice(target, 0, id); change(role, ids);
  }
  return <fieldset><legend>Media assignments</legend>
    <input type="hidden" name="manageAssets" value="1" />
    <input type="hidden" name="primaryVideo" value={chosen} />
    {assetRolesList.map(role => <fieldset className="studio-section" key={role}><legend>{({ cover: "Cover image", poster: "Poster image", landscape: "Project videos · Landscape", vertical: "Project videos · Vertical", photography: "Photography" })[role]}</legend>
      <button type="button" className="studio-action" onClick={() => setPicker(role)}>Choose from Media Library</button>
      <button type="button" className="studio-action" onClick={() => change(role, [])}>None / Clear {role}</button>
      {!refs[role]?.length && <p>No assignment</p>}
      <ul className="studio-media-grid">{(refs[role] ?? []).map((id, index) => {
        const asset = assets.find(asset => asset.id === id);
        if (!asset) return <li key={id}><input type="hidden" name={`asset-${role}`} value={id} /><p>Unavailable asset: {id.split("/")[1]}</p><button type="button" onClick={() => change(role, (refs[role] ?? []).filter(value => value !== id))}>Remove unavailable asset</button></li>;
        const orientation = asset.width && asset.height ? asset.width === asset.height ? "square" : asset.width > asset.height ? "landscape" : "vertical" : "unknown orientation";
        return <li key={id} draggable onDragStart={() => setDrag({ role, id })} onDragEnd={() => setDrag(null)}
          onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (drag?.role === role) move(role, drag.id, index); setDrag(null); }}>
          <input type="hidden" name={`asset-${role}`} value={id} />
          <div className="studio-cover">{asset.kind === "image" ? <Image unoptimized src={"/studio/media/preview/" + id} fill sizes="240px" alt="" /> : <span>▶ Video</span>}</div>
          <h4>{asset.displayName}</h4><p>{orientation}{asset.width ? ` · ${asset.width} × ${asset.height}` : ""}</p>
          {role === "photography" && <><label>Caption<input name={"caption:" + id} maxLength={400} defaultValue={photoDetails?.[id]?.caption ?? ""} /></label>
          <label>Alt text<input name={"alt:" + id} maxLength={240} defaultValue={photoDetails?.[id]?.alt ?? ""} /></label></>}
          {["landscape", "vertical"].includes(role) && orientation !== role && orientation !== "unknown orientation" && <small>Aspect ratio differs from slot</small>}
          {asset.kind === "video" && <button type="button" className="studio-action" aria-pressed={chosen === id} onClick={() => setChosen(chosen === id ? "" : id)}>{chosen === id ? "Primary · Clear" : "Set as primary"}</button>}
          <button type="button" className="studio-action" onClick={() => change(role, (refs[role] ?? []).filter(value => value !== id))}>Remove</button>
          <div><button type="button" disabled={!index} aria-label={`Move ${asset.displayName} earlier`} onClick={() => move(role, id, index - 1)}>↑ Earlier</button>
          <button type="button" disabled={index === (refs[role]?.length ?? 0) - 1} aria-label={`Move ${asset.displayName} later`} onClick={() => move(role, id, index + 1)}>↓ Later</button></div>
        </li>;
      })}</ul>
    </fieldset>)}
    <fieldset><legend>Primary homepage video</legend><p>No video is selected automatically. This choice does not change attachments.</p>
      <button type="button" className="studio-action" onClick={() => setChosen("")}>Clear primary</button>
      {!chosen && <p>No primary video selected</p>}
      {videos.map(id => <div key={id}>{assets.find(asset => asset.id === id)?.displayName ?? "Unavailable asset"}
        <button type="button" className="studio-action" aria-pressed={chosen === id} onClick={() => setChosen(id)}>{chosen === id ? "Primary" : "Set as primary"}</button></div>)}
    </fieldset>
    {picker && <AssetPicker assets={assets.filter(asset => asset.kind === assetRoles[picker])} selected={refs[picker] ?? []}
      multiple={!["cover", "poster"].includes(picker)} onApply={ids => change(picker, ids)} onClose={() => setPicker(null)} />}
  </fieldset>;
}
