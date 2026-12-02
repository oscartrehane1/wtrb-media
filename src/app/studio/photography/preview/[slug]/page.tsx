import { notFound, redirect } from "next/navigation";
import { studioSession } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { readGallery } from "@/lib/studio-gallery-store";
import { CaseStudyGallery } from "@/components/media/case-study-gallery";
import { StudioShell } from "@/components/studio/dashboard";
export const dynamic = "force-dynamic";
export const metadata = { title: "Private gallery preview", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  if (!await studioSession()) redirect("/studio");
  const s = studioStorage(); if (!s) notFound();
  const result = await readGallery(s, (await params).slug); if (!result) notFound();
  return <StudioShell projects={false} photography><p>Private saved-gallery preview — not published</p><h1>{result.gallery.title}</h1><p>{result.gallery.description}</p>
    <CaseStudyGallery title={result.gallery.title} images={result.gallery.photos.map(photo => ({ ...photo, src: "/studio/media/preview/" + photo.id, caption: photo.caption || "Photograph" }))} />
  </StudioShell>;
}
