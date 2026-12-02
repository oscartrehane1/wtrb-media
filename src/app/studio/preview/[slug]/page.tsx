import { notFound, redirect } from "next/navigation";
import { StudioShell } from "@/components/studio/dashboard";
import { studioSession } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { getStudioManifest } from "@/lib/studio-blob";
import { isProjectSlug } from "@/lib/project-manifest";
import { assetRolesList } from "@/lib/studio-assets";
import { mediaInventory } from "@/lib/studio-media";

export const dynamic = "force-dynamic";
export const metadata = { title: "Private Studio preview", robots: { index: false, follow: false } };
export default async function Preview({ params }: { params: Promise<{ slug: string }> }) {
  if (!await studioSession()) redirect("/studio");
  const storage = studioStorage();
  if (!storage) notFound();
  const { slug } = await params;
  if (!isProjectSlug(slug)) notFound();
  const result = await getStudioManifest(storage, slug);
  if (result.kind !== "valid" || result.manifest.publicationStatus === "published") notFound();
  const project = result.manifest;
  const assets = await mediaInventory(storage);
  return <StudioShell projects><p className="studio-notice">Private saved-project preview · Not published</p>
    <h1>{project.title}</h1><p>{project.subtitle}</p><p>{project.summary}</p>
    <h2>Campaign objective</h2><p>{project.campaignObjective}</p>
    <h2>Audience</h2><p>{project.targetAudience}</p><h2>Creative strategy</h2><p>{project.creativeStrategy}</p>
    <ul>{project.deliverables.map(item => <li key={item}>{item}</li>)}</ul>
    {assetRolesList.map(role => project.assetReferences?.[role]?.length ? <section className="studio-section" key={role}><h2>{role}</h2>
      {project.assetReferences[role]!.map(id => <div key={id}>
        <h3>{assets.find(asset => asset.id === id)?.displayName ?? "Unavailable asset"}</h3>
        {role === "landscape" || role === "vertical" ? <video style={{ maxWidth: "100%", maxHeight: "70vh" }} src={"/studio/media/preview/" + id} controls playsInline preload="none" /> :
          // Private authenticated preview: do not send to an unauthenticated optimiser.
          // eslint-disable-next-line @next/next/no-img-element
          <img style={{ maxWidth: "100%" }} src={"/studio/media/preview/" + id} alt={project.photoDetails?.[id]?.alt || id.split("/")[1]} loading="lazy" />}
        {project.photoDetails?.[id]?.caption && <p>{project.photoDetails[id].caption}</p>}
        {project.primaryVideo === id && <p>Primary homepage video</p>}
      </div>)}</section> : null)}
  </StudioShell>;
}
