import { dearEvanHansenStudy, dearEvanHansenCard, dearEvanHansenMediaApproved, dearEvanHansenMediaSlug, dearEvanHansenFilms, dearEvanHansenManifest, dearEvanHansenOverview, dearEvanHansenCapabilities } from "@/content/dear-evan-hansen";
import "server-only";
import { cache } from "react";
import { caseStudies } from "@/content/case-studies";
import { portfolioProjects } from "@/content/portfolio";
import { getBlobMedia } from "./blob-media";
import { resolveCaseStudyMedia } from "./case-study-media-resolver";
import { allowLegacyOslo, getLiveManifest, getProjectCatalogue, getEditorialProject } from "./project-blob";
import { orderProjects } from "./project-discovery";
import { isProjectSlug, osloSlug } from "./project-manifest";
import { manifestToStudy, projectCard, projectMedia } from "./project-presentation";
import type { CaseStudy, PortfolioProject, ResolvedCaseStudyMedia } from "@/types/media";

type PublicProject = {
  slug: string; featured: boolean; displayOrder: number; study: CaseStudy;
  media: ResolvedCaseStudyMedia; card: PortfolioProject; socialImage?: string;
};

const legacy = caseStudies.find(({ slug }) => slug === osloSlug)!;
const legacyCard = portfolioProjects.find(({ caseStudySlug }) => caseStudySlug === osloSlug)!;

export const getPublicProjects = cache(async () => {
  const catalogue = await getProjectCatalogue();
  const includeLegacy = catalogue.legacyOslo || catalogue.projects.some(({ manifest }) => manifest.slug === osloSlug);
  const legacyAssets = includeLegacy ? await getBlobMedia() : undefined;
  const legacyMedia = legacyAssets ? resolveCaseStudyMedia(legacy, legacyAssets, legacyCard) : undefined;
  const legacyPoster = legacyAssets?.thumbnails["work-01"];
  const projects = catalogue.projects.filter(project => ![dearEvanHansenMediaSlug, "dear-evan-hansen"].includes(project.manifest.slug)).map<PublicProject>((project) => {
    const { manifest } = project;
    const isOslo = manifest.slug === osloSlug;
    const study = { ...manifestToStudy(project), ...(isOslo ? {
      disclaimer: legacy.disclaimer, credits: legacy.credits, productionApproach: legacy.productionApproach,
      distributionChannels: legacy.distributionChannels, successMeasures: manifest.verifiedResults ? [] : legacy.successMeasures,
    } : {}) };
    const media = projectMedia(project, isOslo ? legacyMedia : undefined);
    return { slug: manifest.slug, featured: manifest.featured, displayOrder: manifest.displayOrder, study, media,
      card: projectCard(project, media, isOslo ? legacyPoster : undefined), socialImage: project.assets.cover ?? (isOslo ? legacyPoster : undefined) };
  });
  if (catalogue.legacyOslo && legacyMedia) {
    projects.push({ slug: osloSlug, featured: true, displayOrder: 0, study: legacy, media: legacyMedia,
      card: { ...legacyCard, poster: legacyPoster ?? legacyMedia.landscape?.poster ?? null,
        video: legacyAssets?.videos["work-01"] ?? legacyCard.video }, socialImage: legacyPoster });
  }
  // This editorial entry cannot be replaced by an unreviewed uploaded manifest.
  const existing = projects.findIndex(project => project.slug === dearEvanHansenStudy.slug);
  if (existing >= 0) projects.splice(existing, 1);
  const theatreProject = dearEvanHansenMediaApproved ? await getEditorialProject(dearEvanHansenManifest).catch(() => null) : null;
  const knownAssets = { manifest: dearEvanHansenManifest,
    assets: { "vertical-01": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-01.jpg`, "vertical-02": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-02.jpg`, ...(theatreProject?.assets ?? {}) },
    videos: { "vertical-01": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-01.mp4`, "vertical-02": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-02.mp4`, ...(theatreProject?.videos ?? {}) },
  };
  const theatreMedia: ResolvedCaseStudyMedia = dearEvanHansenMediaApproved ? projectMedia(knownAssets)
    : { landscape: null, vertical: [], photography: [] };
  theatreMedia.vertical = theatreMedia.vertical.map(film => ({ ...film, ...dearEvanHansenFilms[film.id as keyof typeof dearEvanHansenFilms] }));
  if (dearEvanHansenMediaApproved) projects.push({ slug: dearEvanHansenStudy.slug, featured: false, displayOrder: 1,
    study: dearEvanHansenStudy, media: theatreMedia,
    card: { ...dearEvanHansenCard, year: 2026, overview: dearEvanHansenOverview, capabilityGroups: dearEvanHansenCapabilities, films: [...theatreMedia.vertical, ...(theatreMedia.landscape ? [theatreMedia.landscape] : []), ...(theatreMedia.additionalLandscape ?? [])], creativeApproach: dearEvanHansenStudy.creativeStrategy, capabilities: ["Live performance cinematography", "Promotional filmmaking", "Social media content", "Vox pop interviews", "Creative editing", "Audio restoration and mastering", "Sound design", "Motion graphics", "Rotoscoping and compositing", "Visual finishing"], video: theatreMedia.vertical[0]?.video ?? null, poster: theatreMedia.vertical[0]?.poster ?? null } });
  return orderProjects(projects.map(project => ({ ...project, card: { ...project.card,
    films: project.card.films ?? [...(project.media.landscape ? [project.media.landscape] : []), ...(project.media.additionalLandscape ?? []), ...project.media.vertical],
    creativeApproach: project.card.creativeApproach ?? project.study.creativeStrategy,
    capabilities: project.card.capabilities ?? project.study.deliverables,
  } })));
});

export const getPublicProject = cache(async (slug: string) => {
  if (!isProjectSlug(slug)) return null;
  const project = (await getPublicProjects()).find((item) => item.slug === slug);
  if (!project) return null;
  try {
    if (slug === dearEvanHansenStudy.slug) return project;
    if (slug === osloSlug) return await allowLegacyOslo() ? project : null;
    const current = await getLiveManifest(slug);
    return current.kind === "valid" && current.manifest.publicationStatus === "published" ? project : null;
  } catch {
    return null;
  }
});
