"use client";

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

  return (
    <AnimatePresence>
      {project ? (
        <motion.div
          className="media-dialog"
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.25 }}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) stableClose();
          }}
        >
          <div
            ref={dialogRef}
            className="media-dialog__panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="video-dialog-title"
          >
            <button className="media-dialog__close" type="button" onClick={stableClose} aria-label="Close video player">
              Close <span aria-hidden="true">×</span>
            </button>
            <div className="media-dialog__stage" style={{ aspectRatio: (current ?? project).aspectRatio.replace(":", " / ") }}>
              {project.youtubeVideoId ? (
                <PrivateYouTubePlayer key={project.id} videoId={project.youtubeVideoId} title={`${project.title} video player`} />
              ) : current?.video ? (
                <video
                  key={film?.id ?? project.id}
                  ref={videoRef}
                  controls
                  muted
                  playsInline
                  preload={project.films ? "none" : "metadata"}
                  poster={current?.poster ?? undefined}
                >
                  <source src={current.video.src} type={current.video.type} />
                  Your browser does not support embedded video.
                </video>
              ) : project.externalUrl ? (
                <a className="media-dialog__external" href={project.externalUrl} target="_blank" rel="noreferrer">
                  Watch film on external player <span aria-hidden="true">↗</span>
                </a>
              ) : (
                <div className="media-dialog__empty"><p>Film coming soon</p></div>
              )}
            </div>
            <div className="media-dialog__caption">
              <div><p>{project.category}</p><h2 id="video-dialog-title">{project.title}</h2></div>
              <p>{project.clientType}{project.year ? ` · ${project.year}` : ""}</p>
              <p>{project.description}</p>
              {project.films ? <div aria-label="Project films">{project.films.map((item, index) => <button className="button" type="button" key={item.id} aria-pressed={film?.id === item.id} onClick={() => { videoRef.current?.pause(); setFilmId(item.id); }}>{item.label}{index === 0 ? " · Primary film" : ""}</button>)}<p>{film?.description}</p></div> : null}
              {project.creativeApproach ? <section><h3>Creative approach</h3><p>{project.creativeApproach}</p></section> : null}
              {project.capabilities ? <section><h3>Production capabilities</h3><ul>{project.capabilities.map(item => <li key={item}>{item}</li>)}</ul></section> : null}
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
