import Link from "next/link";
import Image from "next/image";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { StudioShell } from "../../src/components/studio/dashboard";
import { GalleryEditor } from "../../src/components/studio/gallery-editor";
import { CaseStudyGallery } from "../../src/components/media/case-study-gallery";
import { MediaLibrary } from "../../src/components/studio/media-library";
import { assetRolesList } from "../../src/lib/studio-assets";
import { ProjectView } from "./project-view";
import type { Payload } from "./types";
function App() {
  const [payload, setPayload] = useState<Payload | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const match = /^\/studio\/preview\/([^/]+)$/.exec(window.location.pathname);
    if (match) q.set("edit", match[1]);
    const controller = new AbortController();
    fetch("/studio/data?" + q, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setPayload(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Studio is temporarily unavailable. Please reload.");
      });
    return () => controller.abort();
  }, []);
  if (error)
    return (
      <main className="studio page-shell">
        <h1>Private Studio</h1>
        <p role="alert">{error}</p>
      </main>
    );
  if (!payload)
    return (
      <main className="studio page-shell">
        <h1>Private Studio</h1>
        <p role="status">Loading…</p>
      </main>
    );
  if (!payload.authenticated)
    return (
      <main className="studio page-shell">
        <p className="eyebrow">WtRB Media</p>
        <h1>Private Studio</h1>
        <Link
          className="button button--light"
          href="/api/auth/signin"
          prefetch={false}
        >
          Sign in with GitHub
        </Link>
        <p>Access is restricted to the authorised administrator.</p>
      </main>
    );
  const path = window.location.pathname,
    q = new URLSearchParams(window.location.search);
  if (path === "/studio/media")
    return (
      <StudioShell projects={false} media>
        <h1>Media Library</h1>
        <p>
          Private assets for reuse in Studio. Uploads do not publish anything.
        </p>
        <MediaLibrary assets={payload.assets} />
      </StudioShell>
    );
  if (path.startsWith("/studio/photography/preview/")) {
    const g = payload.galleries.find(
      (g) => g.gallery.slug === path.split("/").at(-1),
    )?.gallery;
    return (
      <StudioShell projects={false} photography>
        {g ? (
          <>
            <p>Private saved-gallery preview — not published</p>
            <h1>{g.title}</h1>
            <p>{g.description}</p>
            <CaseStudyGallery
              title={g.title}
              images={g.photos.map((p) => ({
                ...p,
                src: "/studio/media/preview/" + p.id,
              }))}
            />
          </>
        ) : (
          <p>Gallery unavailable.</p>
        )}
      </StudioShell>
    );
  }
  if (path === "/studio/photography") {
    const selected = payload.galleries.find(
      (g) => g.gallery.slug === q.get("edit"),
    );
    return (
      <StudioShell projects={false} photography>
        <h1>Photography</h1>
        <p>Private galleries. Saving never publishes.</p>
        <a className="studio-action" href="/studio/photography?create=1">
          Create gallery
        </a>
        <ul>
          {payload.galleries.map(({ gallery: g }) => (
            <li key={g.slug}>
              <a href={"/studio/photography?edit=" + g.slug}>{g.title}</a> ·{" "}
              {g.status}
            </li>
          ))}
        </ul>
        {selected || q.has("create") ? (
          <GalleryEditor
            assets={payload.assets}
            initial={selected?.gallery}
            revision={selected?.revision}
          />
        ) : null}
      </StudioShell>
    );
  }
  if (path.startsWith("/studio/preview/")) {
    const p = payload.current?.manifest;
    return (
      <StudioShell projects>
        {p ? (
          <>
            <p>Private saved-project preview — not published</p>
            <h1>{p.title}</h1>
            <p>{p.subtitle}</p>
            <p>{p.summary}</p>
            <h2>Campaign objective</h2>
            <p>{p.campaignObjective}</p>
            <h2>Audience</h2>
            <p>{p.targetAudience}</p>
            <h2>Creative strategy</h2>
            <p>{p.creativeStrategy}</p>
            <ul>
              {p.deliverables.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            {assetRolesList.map((role) => (
              <section key={role}>
                <h2>{role}</h2>
                {p.assetReferences?.[role]?.map((id) => (
                  <figure key={id}>
                    {role === "landscape" || role === "vertical" ? (
                      <video
                        controls
                        playsInline
                        preload="none"
                        src={"/studio/media/preview/" + id}
                        style={{ maxWidth: "100%", maxHeight: "70vh" }}
                      />
                    ) : (
                      <Image
                        unoptimized
                        width={960}
                        height={540}
                        src={"/studio/media/preview/" + id}
                        alt={p.photoDetails?.[id]?.alt || id.split("/")[1]}
                        loading="lazy"
                        style={{ maxWidth: "100%" }}
                      />
                    )}
                    <figcaption>{p.photoDetails?.[id]?.caption}</figcaption>
                  </figure>
                ))}
              </section>
            ))}
          </>
        ) : (
          <p>Project unavailable.</p>
        )}
      </StudioShell>
    );
  }
  return <ProjectView payload={payload} />;
}
createRoot(document.getElementById("studio-root")!).render(<App />);
