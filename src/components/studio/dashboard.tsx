import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { StudioProject, studioDashboard } from "@/lib/studio-dashboard";

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const count = new Intl.NumberFormat("en-GB");

export function StudioShell({ projects, media, photography, children }: { projects: boolean; media?: boolean; photography?: boolean; children: ReactNode }) {
  return <div className="studio-shell">
    <a className="studio-skip" href="#studio-main">Skip to Studio content</a>
    <aside className="studio-sidebar">
      <Link className="studio-brand" href="/studio">WtRB MEDIA <span>Studio</span></Link>
      <nav aria-label="Studio navigation">
        <Link href="/studio" aria-current={!projects && !media && !photography ? "page" : undefined}>Overview</Link>
        <Link href="/studio?view=projects" aria-current={projects ? "page" : undefined}>Projects</Link>
        <Link href="/studio/media" aria-current={media ? "page" : undefined}>Media Library</Link>
        <Link href="/studio/photography" aria-current={photography ? "page" : undefined}>Photography</Link>
        <ul className="studio-future">
          {["Website", "Client Delivery"].map(label => <li key={label}>{label} <small>Coming soon</small></li>)}
        </ul>
      </nav>
      <div className="studio-account">
        <span>Administrator</span>
        <form method="post" action="/studio/auth/logout"><button className="studio-action" type="submit">Sign out</button></form>
      </div>
    </aside>
    <main id="studio-main" tabIndex={-1} className="studio-main">{children}</main>
  </div>;
}

function ProjectList({ projects, canWrite, development }: { projects: StudioProject[]; canWrite: boolean; development: boolean }) {
  if (!projects.length) return <p className="studio-notice">No projects were found.</p>;
  return <ul className="studio-project-list">
    {projects.map(project => <li key={project.slug}>
      <div className="studio-cover">
        {project.cover ? <Image src={project.cover} alt="" fill sizes="(max-width: 480px) 72px, 100px" /> : <span aria-hidden="true">WtRB</span>}
      </div>
      <div className="studio-project-name"><h3>{project.title}</h3><p>{project.slug}</p></div>
      <div className="studio-project-meta">
        <span className="studio-badge" data-status={project.status}>{project.status}</span>
        {project.updated !== null ? <time dateTime={new Date(project.updated).toISOString()}>{date.format(project.updated)}</time> : <span>Date unavailable</span>}
      </div>
      {["published", "legacy"].includes(project.status) && !development
        ? <Link className="studio-action" aria-label={`View live case study: ${project.title}`} href={`/work/${project.slug}`}>View live</Link>
        : project.editable && canWrite
          ? <Link className="studio-action" aria-label={`Edit draft: ${project.title}`} href={`/studio?edit=${project.slug}#studio-editor`}>Edit draft</Link>
          : <span className="studio-readonly">Read-only</span>}
    </li>)}
  </ul>;
}

export function StudioDashboard({ data, projects, canWrite, development }: {
  data: Awaited<ReturnType<typeof studioDashboard>>; projects: boolean; canWrite: boolean; development: boolean;
}) {
  const ready = data.kind === "ready";
  const bytes = ready ? data.bytes : null;
  const storage = bytes === null ? null : bytes < 1024 * 1024
    ? `${count.format(bytes)} B` : `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(bytes / 1024 ** 2)} MiB`;
  const metrics = [
    ["Published projects", ready ? data.published : null, "Includes the legacy fallback when active."],
    ["Draft projects", ready ? data.drafts : null, "Validated, unpublished project manifests."],
    ["Project media", ready ? data.media : null, "Recognised assets under projects/."],
    ["Project storage", storage, "Objects under projects/ only; excludes legacy and other files."],
  ] as const;
  return <>
    <header className="studio-heading">
      <div><p className="eyebrow">{development ? "Development store · Private workspace" : "Private workspace"}</p><h1>{projects ? "Projects" : "Overview"}</h1>
        <p>{projects ? "Manage drafts and view your live case studies." : "A snapshot of your portfolio and project activity."}</p></div>
      {canWrite && ready && <Link className="button button--light" href="/studio?create=1#studio-editor">Create draft</Link>}
    </header>
    {!projects && <dl className="studio-metrics">{metrics.map(([label, value, note]) => <div key={label}>
      <dt>{label}</dt><dd>{typeof value === "number" ? count.format(value) : value ?? "Unavailable"}<small>{note}</small></dd>
    </div>)}</dl>}
    <section className="studio-section" aria-labelledby="studio-projects">
      <div className="studio-section-heading">
        <div><h2 id="studio-projects">{projects ? "Project inventory" : "Recent projects"}</h2>
          <p>{projects ? "Published and legacy projects are read-only." : "Sorted by the last verified manifest upload. Unknown dates appear last."}</p></div>
        {!projects && <Link className="studio-action" href="/studio?view=projects">All projects</Link>}
      </div>
      {data.kind === "unconfigured" ? <p className="studio-notice">No verified project store is connected. Local Studio requires a separate development Blob store; production credentials are not used. Project counts, activity and media totals are unavailable.</p>
        : data.kind === "unavailable" ? <p className="studio-notice">Studio couldn’t verify a complete project inventory. Try again later; partial totals are not shown.</p>
          : <>
            {data.unreadable > 0 && <p className="studio-notice">Some manifests could not be verified. Project totals are unavailable; only verified projects are shown.</p>}
            <ProjectList projects={projects ? data.projects : data.projects.slice(0, 5)} canWrite={canWrite} development={development} />
            {!projects && !data.projects.some(project => project.updated !== null) && <p className="studio-notice">No verified project update dates are available.</p>}
          </>}
      {!canWrite && <p className="studio-local-note">Draft writes are disabled while project storage is unavailable.</p>}
      {development && <p className="studio-local-note">Sample inventory only. Development media is not served through public routes; the legacy Oslo entry is a local fallback, not a production status check.</p>}
    </section>
  </>;
}
