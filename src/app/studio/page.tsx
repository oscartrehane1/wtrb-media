import type { Metadata } from "next";
import Link from "next/link";
import { studioConfig, studioSession } from "@/lib/studio-auth";
import { getStudioDashboard, getStudioManifest } from "@/lib/studio-blob";
import { StudioDashboard, StudioShell } from "@/components/studio/dashboard";
import { studioStorage } from "@/lib/studio-storage";
import { mediaInventory } from "@/lib/studio-media";
import { ProjectAssets } from "@/components/studio/project-assets";
import { isProjectSlug, osloSlug } from "@/lib/project-manifest";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Studio", robots: { index: false, follow: false } };

export default async function Studio({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string; create?: string; auth?: string; view?: string }> }) {
  const session = await studioSession();
  if (!session) return <main className="studio page-shell">
    <p className="eyebrow">WtRB Media</p><h1>Private Studio</h1>
    {(await searchParams).auth === "unavailable" && <p role="status">Studio sign-in was not available for this attempt.</p>}
    {studioConfig() ? <Link className="button button--light" href="/api/auth/signin" prefetch={false}>Sign in with GitHub</Link> : <p>Studio sign-in is not configured.</p>}
  </main>;
  const { edit, saved, create, view } = await searchParams;
  const storage = studioStorage();
  const projects = view === "projects" || Boolean(edit || create);
  const selected = typeof edit === "string" && isProjectSlug(edit) && edit !== osloSlug ? edit : null;
  const [requested, data] = await Promise.all([
    selected && storage ? getStudioManifest(storage, selected).catch(() => null) : null,
    getStudioDashboard(storage),
  ]);
  const canWrite = Boolean(storage && data.kind === "ready");
  const project = requested?.kind === "valid" && requested.manifest.publicationStatus !== "published" && requested.etag ? requested : null;
  const draft = project?.manifest;
  const showEditor = canWrite && (create === "1" || Boolean(draft));
  const assets = showEditor && storage ? await mediaInventory(storage).catch(() => null) : null;
  const fields = [
    ["title", "Title", 120], ["subtitle", "Subtitle", 240], ["sector", "Sector", 100],
    ["projectType", "Project type", 100], ["summary", "Summary", 600],
    ["campaignObjective", "Campaign objective", 2000], ["targetAudience", "Target audience", 2000],
    ["creativeStrategy", "Creative strategy", 3000],
  ] as const;
  return <StudioShell projects={projects}>
    <StudioDashboard data={data} projects={projects} canWrite={canWrite} development={storage?.kind === "development"} />
    {selected && !draft ? <p role="status">This project is unavailable for draft editing.</p> : null}
    {canWrite && (create === "1" || draft) && <section className="studio-section" aria-labelledby="studio-editor">
      <h2 id="studio-editor" tabIndex={-1}>{draft ? "Edit draft" : "New draft"}</h2>
      {saved === "1" ? <p role="status">Draft saved.</p> : null}
      <form className="studio-editor" method="post" action="/studio/drafts">
        {project && <><input type="hidden" name="slug" value={draft?.slug} /><input type="hidden" name="etag" value={project.etag} /></>}
        {fields.map(([key, label, limit]) => <label key={key}>{label}
          {limit > 240 ? <textarea name={key} maxLength={limit} defaultValue={draft?.[key]} required /> :
            <input name={key} maxLength={limit} defaultValue={draft?.[key]} required />}
        </label>)}
        <label>Project status<select name="status" defaultValue={draft?.status ?? "independent"}><option value="independent">Independent</option><option value="commissioned">Commissioned</option></select></label>
        <label>Project type<select name="projectClass" defaultValue={draft?.projectClass ?? "portfolio"}><option value="portfolio">Portfolio Project</option><option value="client">Client Project — private</option></select></label>
        <label>Deliverables (one per line)<textarea name="deliverables" required defaultValue={draft?.deliverables.join("\n")} /></label>
        <label>Display order<input type="number" name="displayOrder" min="0" max="9999" required defaultValue={draft?.displayOrder ?? 10} /></label>
        <label className="studio-check"><input type="checkbox" name="featured" defaultChecked={draft?.featured} /> Featured</label>
        {storage && <label>Publication stage<select name="publicationStatus" defaultValue={draft?.publicationStatus ?? "draft"}><option value="draft">Draft</option><option value="ready">Ready to publish (private)</option><option disabled value="published">Published — promotion disabled</option></select></label>}
        {draft && <Link href={`/studio/preview/${draft.slug}`}>Preview saved project</Link>}
        {assets ? <fieldset>
          <legend>Media Library attachments</legend>
          <ProjectAssets key={project?.etag ?? "new"} assets={assets} initial={draft?.assetReferences} primary={draft?.primaryVideo} photoDetails={draft?.photoDetails} />
        </fieldset> : storage && <p>Media Library is unavailable. Existing attachments will be preserved.</p>}
        <button className="button button--light">Save Project</button>
      </form>
    </section>}
  </StudioShell>;
}
