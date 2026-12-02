"use client";

import Image from "next/image";
import { uploadPresigned } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { assetTypes, parseStudioAsset, studioAssetPrefix } from "@/lib/studio-assets";
import { uploadStudioS3, forgetStudioS3Upload } from "@/lib/studio-s3-browser";

type Item = NonNullable<ReturnType<typeof parseStudioAsset>> & { size: number; uploadedAt: string; displayName: string; revision: string; width?: number; height?: number; provider?: "s3-poc" };
const sizeLabel = (size: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(size / (size >= 1024 ** 3 ? 1024 ** 3 : 1024 ** 2)) + (size >= 1024 ** 3 ? " GiB" : " MiB");
const preview = (id: string) => "/studio/media/preview/" + id;

export function MediaLibrary({ assets, s3 = false }: { assets: Item[]; s3?: boolean }) {
  const router = useRouter();
  const active = useRef(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState("newest");
  const [selected, setSelected] = useState("");
  const [dirty, setDirty] = useState(false);
  const savingDimensions = useRef(new Set<string>());
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [retry, setRetry] = useState<{ file: File; id: string } | null>(null);
  const selection = assets.find(asset => asset.id === selected);
  const filtered = [...new Map(assets.map(asset => [asset.id, asset])).values()].filter(asset => (kind === "all" || asset.kind === kind) && (asset.displayName + " " + asset.filename).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => sort === "name" ? a.displayName.localeCompare(b.displayName) : sort === "size" ? b.size - a.size : b.uploadedAt.localeCompare(a.uploadedAt));
  const [dimensions, setDimensions] = useState<Record<string, { width: number; height: number }>>({});
  async function rename(event: React.FormEvent<HTMLFormElement>, asset: Item) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/studio/media/metadata", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: asset.id, revision: asset.revision, metadata: {
          displayName: String(form.get("displayName")).trim(),
          ...(dimensions[asset.id] ?? (asset.width && asset.height ? { width: asset.width, height: asset.height } : {})),
        } }) });
      setStatus(response.ok ? "Display name saved." : "Metadata not saved. Reload before retrying.");
      if (response.ok) router.refresh();
      if (response.ok) setDirty(false);
    } catch { setStatus("Metadata could not be saved. Try again later."); }
  }

  async function send(file: File, previousId?: string) {
    if (active.current) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const mime = assetTypes[ext as keyof typeof assetTypes];
    const name = file.name.slice(0, -(ext.length + 1)).replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^[^a-zA-Z0-9]+/, "").slice(0, 120) || "asset";
    const id = previousId ?? `${crypto.randomUUID()}/${name}.${ext}`;
    const asset = parseStudioAsset(id);
    if (!asset || !mime || (file.type && file.type !== mime) || !file.size || file.size > asset.maxBytes) {
      setStatus("Choose a JPEG, PNG, WebP, MP4 or WebM within the size limits.");
      return;
    }
    active.current = true;
    setProgress(0); setStatus("Uploading " + asset.filename); setRetry(null);
    try {
      if (s3) {
        await uploadStudioS3(file, asset.filename, mime, setProgress);
        setStatus("Upload verified and registered privately in the development S3 library.");
        router.refresh();
        return;
      }
      // A lost completion response should not create a duplicate on retry.
      const alreadySaved = previousId && (await fetch(preview(id), { method: "HEAD", cache: "no-store" })).ok;
      if (!alreadySaved) await uploadPresigned(studioAssetPrefix + id, file, {
        access: "private", contentType: mime, handleUploadUrl: "/studio/media/upload",
        clientPayload: JSON.stringify({ size: file.size, mime }), multipart: file.size > 100 * 1024 ** 2,
        onUploadProgress: ({ percentage }) => setProgress(percentage),
      });
      setStatus("Upload complete. The asset is private.");
      router.refresh();
    } catch {
      setStatus("Upload did not complete. Check your connection or sign-in, then retry.");
      setRetry({ file, id });
    } finally { active.current = false; setProgress(null); }
  }
  return <>
    <section className="studio-section" aria-labelledby="studio-upload"
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (e.dataTransfer.files[0]) void send(e.dataTransfer.files[0]); }}>
      <h2 id="studio-upload">Upload media</h2>
      <p>Drop one file here or choose a file. Images up to 50 MiB; MP4 and WebM up to 20 GiB.</p>
      {s3 && <p>S3 development POC. To resume after closing the browser, select the same file again. No asset is published.</p>}
      <label className="studio-media-field">Choose file <input type="file" accept={Object.values(assetTypes).join(",")} disabled={progress !== null}
        onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void send(file); }} /></label>
      <p role="status">{status}</p>
      {progress !== null && <progress aria-label="Upload progress" value={progress} max={100} />}
      {retry && <button className="studio-action" onClick={() => void send(retry.file, retry.id)}>Retry upload</button>}
      {s3 && retry && <button className="studio-action" onClick={() => { forgetStudioS3Upload(); setRetry(null); setStatus("Local recovery cleared. Select the file to start a new upload. Incomplete S3 parts await lifecycle cleanup."); }}>Start a new upload instead</button>}
    </section>
    <section className="studio-section" aria-labelledby="studio-assets">
      <h2 id="studio-assets">Assets</h2>
      <div className="studio-media-filters">
        <label>Search <input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label>Type <select value={kind} onChange={e => setKind(e.target.value)}><option value="all">All media</option><option value="image">Images</option><option value="video">Video</option></select></label>
        <label>Sort <select value={sort} onChange={e => setSort(e.target.value)}><option value="newest">Newest</option><option value="name">Filename</option><option value="size">Largest</option></select></label>
      </div>
      {!filtered.length ? <p className="studio-notice">{assets.length ? "No assets match your filters." : "No media uploaded yet."}</p> : <ul className="studio-media-grid">
        {filtered.map(asset => <li key={asset.id}>
          <div className="studio-cover">{asset.kind === "image"
            ? <Image unoptimized src={preview(asset.id)} alt="" fill sizes="250px" />
            : <span aria-hidden="true">▶ Video</span>}</div>
          <a href="#asset-detail" className="studio-action" onClick={event => {
            if (dirty && !window.confirm("Discard unsaved display-name changes?")) { event.preventDefault(); return; }
            setDirty(false); setStatus(""); setSelected(asset.id);
          }}>{asset.displayName}</a>
          <p>{asset.mime} · {sizeLabel(asset.size)} · {asset.provider === "s3-poc" ? "S3 POC" : "Blob"}</p><time dateTime={asset.uploadedAt}>{asset.uploadedAt.slice(0, 10)}</time>
        </li>)}
      </ul>}
      <section id="asset-detail" tabIndex={-1} aria-label="Asset details">
        {selection && <div key={selection.id}><h3>{selection.displayName}</h3><p>Original filename: {selection.filename}</p><p>{selection.mime} · {sizeLabel(selection.size)} · Uploaded {selection.uploadedAt.slice(0, 10)}</p>
          <form key={"metadata-" + selection.revision} onChange={() => setDirty(true)} onSubmit={event => void rename(event, selection)}>
            <label>Display name <input name="displayName" required maxLength={120} defaultValue={selection.displayName} /></label>
            <button className="studio-action">Save display name and detected dimensions</button>
          </form>
          {(dimensions[selection.id] ?? (selection.width && selection.height ? selection : null)) && <p>Dimensions: {(dimensions[selection.id] ?? selection).width} × {(dimensions[selection.id] ?? selection).height}</p>}
          {selection.kind === "video" ? <video src={preview(selection.id)} controls preload="metadata" playsInline onLoadedMetadata={event => {
            const { videoWidth: width, videoHeight: height } = event.currentTarget;
            if (width && height) setDimensions(previous => ({ ...previous, [selection.id]: { width, height } }));
            if (width && height && !selection.width && !savingDimensions.current.has(selection.id)) {
              savingDimensions.current.add(selection.id);
              void fetch("/studio/media/metadata", { method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: selection.id, revision: selection.revision, metadata: { displayName: selection.displayName, width, height } }),
              }).then(response => { if (response.ok) router.refresh(); else setStatus("Dimensions not saved. Reload and retry metadata save."); }).catch(() => setStatus("Dimensions could not be saved."));
            }
          }} />
            : <Image unoptimized src={preview(selection.id)} alt={selection.filename} width={960} height={540} className="studio-media-detail-image" />}
          <p className="studio-local-note">Private workspace asset · {selection.id}</p></div>}
      </section>
    </section>
  </>;
}
