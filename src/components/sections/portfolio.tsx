"use client";

import Link from "next/link";
import { useState } from "react";
import { VideoDialog } from "@/components/media/video-dialog";
import { PortfolioThumbnail } from "@/components/media/portfolio-thumbnail";
import { Reveal } from "@/components/ui/reveal";
import { SectionHeading } from "@/components/ui/section-heading";
import type { PortfolioProject } from "@/types/media";

type PortfolioProps = { projects: PortfolioProject[] };

export function Portfolio({ projects, listing = false }: PortfolioProps & { listing?: boolean }) {
  const [activeProject, setActiveProject] = useState<PortfolioProject | null>(null);

  return (
    <section id="work" className="section section--work page-shell" aria-labelledby="work-title">
      <Reveal><div id="work-title"><SectionHeading eyebrow={listing ? "Portfolio" : "Selected work"} title="Work built around real places and honest experience." /></div></Reveal>
      {!projects.length ? <p>New work will appear here when it’s published.</p> : null}
      <div className="portfolio-grid" data-layout={projects.length === 1 ? "single" : projects.length === 2 ? "pair" : "grid"}>
        {projects.map((project, index) => {
          const playable = Boolean(project.youtubeVideoId || project.video || project.externalUrl);
          const portrait = project.aspectRatio === "9:16" || project.aspectRatio === "4:5";
          const presentation = <>
            <span className="portfolio-project__media">
              <PortfolioThumbnail poster={project.poster} featured={project.featured} category={project.category} contain={portrait} />
            </span>
            <span className="portfolio-project__editorial">
              <span className="portfolio-project__byline">{project.clientType}{project.year ? ` · ${project.year}` : ""}</span>
              <strong className="portfolio-project__title">{project.title}</strong>
              <span className="portfolio-project__category">{project.category}</span>
              <span className="portfolio-project__intro">{project.description}</span>
              {project.capabilities?.length ? <span className="portfolio-project__capabilities">{project.capabilities.slice(0, 4).join(" · ")}</span> : null}
              <span className="portfolio-project__explore">Explore project <span aria-hidden="true">↗</span></span>
            </span>
          </>;
          return <Reveal key={project.id} className={`portfolio-project portfolio-project--${portrait ? "portrait" : "landscape"}`} delay={Math.min(index, 4) * 0.06}>
            {playable ? <button className="portfolio-project__button" type="button" onClick={() => setActiveProject(project)} aria-label={`Explore ${project.title}`}>{presentation}</button>
              : project.caseStudySlug ? <Link className="portfolio-project__button" href={`/work/${project.caseStudySlug}`}>{presentation}</Link>
                : <div className="portfolio-project__button">{presentation}</div>}
          </Reveal>;
        })}
      </div>
      {!listing && projects.length ? <Link className="portfolio-project__link" href="/work">Explore all work <span aria-hidden="true">↗</span></Link> : null}
      <VideoDialog project={activeProject} onClose={() => setActiveProject(null)} />
    </section>
  );
}
