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
  creativeStrategy: "The production’s themes of digital communication, human connection and belonging informed the visual identity of the films.\n\nCustom animated review graphics draw inspiration from digital interfaces, combining illuminated scanning effects with bespoke sound design. Cinematic lighting enhancement preserves the atmosphere of the original stage production, whilst detailed audio restoration creates a more polished listening experience.\n\nThe flagship recap concludes with manually rotoscoped typography, integrating the production’s title into an intimate moment between the central characters.",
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
  targetAudience: dearEvanHansenStudy.targetAudience, creativeStrategy: dearEvanHansenStudy.creativeStrategy.replace(/\s+/g, " "),
  deliverables: [...dearEvanHansenStudy.deliverables], displayOrder: 1, featured: false,
  publicationStatus: "published" as const,
};

export const dearEvanHansenOverview = "A collection of promotional films created for Milton Musical Society’s 2026 production of Dear Evan Hansen, capturing the emotion, energy and storytelling of live musical theatre.\n\nCombining performance cinematography, audience interviews, bespoke motion graphics and detailed audio post-production, the project translates the theatrical experience into engaging digital content.\n\nFrom promoting the final performance to celebrating the completed production, each film was crafted with a distinct purpose whilst maintaining a cohesive visual identity inspired by the show itself.";
export const dearEvanHansenCapabilities = [
 { title: "Production", description: "Live performance cinematography, promotional filmmaking and audience interviews." },
 { title: "Post-production", description: "Creative editing, colour grading, audio restoration, mastering and bespoke sound design." },
 { title: "Creative", description: "Social media content, motion graphics, rotoscoping and compositing." },
];
