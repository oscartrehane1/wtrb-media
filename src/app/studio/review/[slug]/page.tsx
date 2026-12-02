import { notFound, redirect } from "next/navigation";
import { studioSession } from "@/lib/studio-auth";
import { localReviewEnabled, reviewProject } from "@/lib/portfolio-review";
import { Portfolio } from "@/components/sections/portfolio";
export const dynamic = "force-dynamic";
export const metadata = { title: "Private portfolio review", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  if (!localReviewEnabled()) notFound();
  if (!await studioSession()) redirect('/studio');
  const { slug } = await params;
  const project = reviewProject(slug); if (!project) notFound();
  const films = Object.entries(project.films).map(([id, detail]) => ({ ...detail, id, aspectRatio: "9:16" as const,
    video: { src: `/studio/review/${slug}/media/${id}.mp4`, type: "video/mp4" as const }, poster: `/studio/review/${slug}/media/${id}.jpg` }));
  return <main><p>Private local review — publication rights gate remains closed.</p><Portfolio projects={[{ ...project.card, year: 2026, films, video: films[0].video, poster: films[0].poster,
    creativeApproach: project.study.creativeStrategy, capabilities: project.study.deliverables }]} /></main>;
}
