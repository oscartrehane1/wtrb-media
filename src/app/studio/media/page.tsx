import { redirect } from "next/navigation";
import { StudioShell } from "@/components/studio/dashboard";
import { MediaLibrary } from "@/components/studio/media-library";
import { studioSession } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { mediaInventory } from "@/lib/studio-media";

export const dynamic = "force-dynamic";
export const metadata = { title: "Studio Media Library", robots: { index: false, follow: false } };

export default async function Page() {
  if (!(await studioSession())) redirect("/studio");
  const storage = studioStorage();
  const assets = storage ? await mediaInventory(storage).catch(() => null) : null;
  return <StudioShell projects={false} media>
    <header className="studio-heading"><div><p className="eyebrow">{storage?.kind} private workspace</p><h1>Media Library</h1>
      <p>Private assets for reuse in Studio. Uploads do not publish anything.</p></div></header>
    {assets ? <MediaLibrary assets={assets} s3={process.env.STUDIO_S3_POC === "1"} /> : <p className="studio-notice">Media storage is unavailable. Check the private workspace connection and, if enabled, S3 POC role profiles. No storage fallback was attempted.</p>}
  </StudioShell>;
}
