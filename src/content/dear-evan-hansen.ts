import type { CaseStudy, PortfolioProject } from "@/types/media";

// Publication explicitly approved by the owner on 1 December 2026.
export const dearEvanHansenMediaApproved = true;
export const dearEvanHansenMediaSlug = "dear-evan-hansen-2026";
export const dearEvanHansenStudy: CaseStudy = {
  slug: "dear-evan-hansen-2026",
  title: "Dear Evan Hansen",
  subtitle: "Capturing the performance. Extending the experience.",
  classification: "Client production",
  sector: "Theatre & Live Events",
  status: "Promotional films completed for Milton Musical Society’s 2026 production.",
  disclaimer: "The full-show recording is for private cast viewing and is not available on this website.",
  summary: "Promotional films for Milton Musical Society’s 2026 production of Dear Evan Hansen, capturing the emotion, energy and storytelling of live musical theatre in the United Kingdom.",
  objective: "Create distinct promotional films for the final performance and a lasting celebration of the completed production, without claiming measurable ticket sales results or responsibility for the wider marketing campaign.",
  targetAudience: "The cast and production team for the private recording; theatre audiences for the promotional films, subject to permission.",
  creativeStrategy: "Themes of digital communication, human connection and belonging informed a cohesive visual identity. Custom animated review graphics reference digital interfaces, combining illuminated scanning effects with bespoke sound design. The flagship recap concludes with manually rotoscoped title typography integrated into a moment between Evan and Zoe.",
  productionApproach: "Live performance cinematography and audience interviews combine with creative editing, motion graphics and compositing. Cinematic lighting enhancement preserves the theatrical lighting design, while audio restoration, mastering and detailed sound design translate the live experience into polished digital content.",
  deliverables: ["Production Recap — flagship vertical promotional film", "Final Performance Promo — vertical social film"],
  distributionChannels: [], successMeasures: [],
  credits: ["Client — Milton Musical Society", "Production — Dear Evan Hansen (2026)", "Venue — Forest Arts Centre, New Milton", "Service — Event & Production Videography", "Videography and editing — WtRB Media"],
  media: { film: null, poster: null, photography: [] },
};
export const dearEvanHansenCard: PortfolioProject = {
  id: dearEvanHansenStudy.slug, caseStudySlug: dearEvanHansenStudy.slug,
  title: "Dear Evan Hansen", clientType: "Milton Musical Society",
  category: "Theatre & Live Events", description: dearEvanHansenStudy.summary,
  aspectRatio: "9:16", poster: null, video: null,
};

export const dearEvanHansenFilms = {
  "vertical-01": { label: "Production Recap", description: "An emotionally driven recap combining performance footage, audience interviews and critical acclaim, with bespoke motion graphics, cinematic lighting enhancement and carefully crafted sound design." },
  "vertical-02": { label: "Final Performance Promo", description: "Live performance footage and vox pop interviews, edited to generate excitement for the production’s final performance. No ticket sales outcomes are claimed." },
};

export const dearEvanHansenManifest = {
  slug: dearEvanHansenMediaSlug, title: dearEvanHansenStudy.title,
  subtitle: "Theatrical promotional filmmaking", sector: "Theatre & Live Events",
  projectType: "Theatrical promotional filmmaking", status: "commissioned" as const,
  summary: dearEvanHansenStudy.summary, campaignObjective: dearEvanHansenStudy.objective,
  targetAudience: dearEvanHansenStudy.targetAudience, creativeStrategy: dearEvanHansenStudy.creativeStrategy,
  deliverables: [...dearEvanHansenStudy.deliverables], displayOrder: 1, featured: false,
  publicationStatus: "published" as const,
};
