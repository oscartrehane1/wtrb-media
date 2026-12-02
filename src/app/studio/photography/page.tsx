import Link from "next/link";
import { redirect } from "next/navigation";
import { studioSession } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { galleryList, readGallery } from "@/lib/studio-gallery-store";
import { mediaInventory } from "@/lib/studio-media";
import { StudioShell } from "@/components/studio/dashboard";
import { GalleryEditor } from "@/components/studio/gallery-editor";
export const dynamic = "force-dynamic";
export const metadata = { title: "Studio Photography", robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string; create?: string; saved?: string }> }) {
  if (!await studioSession()) redirect("/studio");
  const s = studioStorage(), query = await searchParams;
  if (!s) return <StudioShell projects={false}><p>Photography management requires verified private storage.</p></StudioShell>;
  const inventory = await galleryList(s).catch(() => null);
  const current = query.edit ? await readGallery(s, query.edit).catch(() => null) : null;
  const assets = query.create || current ? await mediaInventory(s).catch(() => null) : null;
  const galleries = inventory ? await Promise.all(inventory.map(slug => readGallery(s, slug).catch(() => null))) : null;
  return <StudioShell projects={false} photography><h1>Photography</h1><p>Private {s.kind} galleries. Saving never publishes.</p>
    <Link className="studio-action" href="/studio/photography?create=1">Create gallery</Link>
    {query.saved === "1" && <p role="status">Gallery saved.</p>}
    {!galleries ? <p>Gallery storage unavailable.</p> : !galleries.length ? <p>No galleries yet.</p> :
      <ul>{galleries.map((entry, index) => <li key={inventory![index]}>{entry ? <><Link href={"/studio/photography?edit=" + entry.gallery.slug}>{entry.gallery.title}</Link> · {entry.gallery.status}</> : "Gallery unavailable"}</li>)}</ul>}
    {query.edit && !current && <p>Selected gallery is unavailable.</p>}
    {(query.create || current) && (assets ? <GalleryEditor key={current?.revision ?? "new"} assets={assets} initial={current?.gallery} revision={current?.revision} /> : <p>Media Library unavailable. Editing is disabled.</p>)}
  </StudioShell>;
}
