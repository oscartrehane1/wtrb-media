"use client";

import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef } from "react";
import { useState } from "react";
import Link from "next/link";
import type { PortfolioProject } from "@/types/media";
import { useDialog } from "@/components/media/use-dialog";
import { YouTubePlayer } from "@/components/media/youtube-player";

type VideoDialogProps = {
  project: PortfolioProject | null;
  onClose: () => void;
};

function PrivateYouTubePlayer({ videoId, title }: { videoId: string; title: string }) {
  const [allowed, setAllowed] = useState(false);
  if (allowed) return <YouTubePlayer videoId={videoId} title={title} />;

  return (
    <div className="youtube-consent">
      <p>Playing this film loads YouTube&apos;s player. YouTube may receive technical information and use storage on your device.</p>
      <button className="button button--light" type="button" onClick={() => setAllowed(true)}>Load YouTube film</button>
      <Link href="/privacy">How embedded video is handled</Link>
    </div>
  );
}

export function VideoDialog({ project, onClose }: VideoDialogProps) {
  const [filmId, setFilmId] = useState("");
  const film = project?.films?.find(item => item.id === filmId) ?? project?.films?.[0];
  const current = project && film ? { ...project, video: film.video, poster: film.poster, aspectRatio: film.aspectRatio } : project;
  const videoRef = useRef<HTMLVideoElement>(null);
  const reduceMotion = useReducedMotion();
  const stableClose = useCallback(() => { videoRef.current?.pause(); setFilmId(""); onClose(); }, [onClose]);
  const dialogRef = useDialog(Boolean(project), stableClose);

  useEffect(() => () => {
    videoRef.current?.pause();
    if (videoRef.current) videoRef.current.currentTime = 0;
  }, [project]);

  if (typeof document === "undefined") return null;
  return createPortal(<AnimatePresence>{project && current ? <motion.div
    className="project-backdrop" initial={{ opacity: reduceMotion ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
    transition={{ duration: reduceMotion ? 0 : .18 }} onMouseDown={event => { if (event.target === event.currentTarget) stableClose(); }}>
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="video-dialog-title"
      className={`project-dialog project-dialog--${current.aspectRatio === "9:16" ? "portrait" : "landscape"}`}>
      <div className="project-dialog__toolbar"><button type="button" onClick={stableClose} aria-label="Close video player">Close <span aria-hidden="true">×</span></button></div>
      <div className="project-dialog__body">
        <header className="project-dialog__header"><p className="eyebrow">{project.category}</p><h1 id="video-dialog-title">{project.title}</h1><p className="project-meta">{project.clientType}{project.year ? ` · ${project.year}` : ""}</p></header>
        <div className="project-dialog__grid">
          <section className="project-dialog__film" aria-label="Project films">
            <div className="project-dialog__player" style={{ aspectRatio: current.aspectRatio.replace(":", "/") }}>
              {project.youtubeVideoId ? <PrivateYouTubePlayer key={project.id} videoId={project.youtubeVideoId} title={project.title} /> : current.video ?
              <video key={film?.id ?? project.id} ref={videoRef} controls muted playsInline preload="none" poster={current.poster ?? undefined} aria-label={film?.label ?? project.title}>
                <source src={current.video.src} type={current.video.type} />Your browser does not support embedded video.
              </video> : project.externalUrl ? <a href={project.externalUrl} target="_blank" rel="noreferrer">Watch film</a> : <p>Film unavailable.</p>}
            </div>
            {film ? <h2 className="project-dialog__film-title">{film.label}</h2> : null}
            {project.films && project.films.length > 1 ? <div className="film-selector" aria-label="Choose a film">{project.films.map((item,index) => <button key={item.id} type="button" aria-pressed={film?.id === item.id} onClick={() => { videoRef.current?.pause(); setFilmId(item.id); }}><span>{String(index + 1).padStart(2,"0")}</span> {item.label}</button>)}</div> : null}
            {film?.description ? <p className="supporting-text">{film.description}</p> : null}
          </section>
          <div className="project-dialog__editorial">
            <section><h2>Project overview</h2>{(project.overview ?? project.description).split("\n\n").map((paragraph,index)=><p key={index}>{paragraph}</p>)}</section>
            {project.creativeApproach ? <section><h2>Creative approach</h2>{project.creativeApproach.split("\n\n").map((paragraph,index)=><p key={index}>{paragraph}</p>)}</section> : null}
            {project.capabilityGroups?.length ? <section className="capability-groups"><h2>Production capabilities</h2>{project.capabilityGroups.map(group=><div key={group.title}><h3>{group.title}</h3><p>{group.description}</p></div>)}</section> : project.capabilities?.length ? <section className="capability-groups"><h2>Production capabilities</h2><ul>{project.capabilities.map(item=><li key={item}>{item}</li>)}</ul></section> : null}
            <section className="project-enquiry"><h2>Have a story worth sharing?</h2><p>Let’s talk about your next production.</p><Link className="button button--light" href="/#contact" onClick={stableClose}>Start a project</Link></section>
          </div>
        </div>
      </div>
    </div>
  </motion.div> : null}</AnimatePresence>, document.body);
}
