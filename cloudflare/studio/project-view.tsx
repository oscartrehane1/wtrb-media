import Link from "next/link";
import {
  StudioDashboard,
  StudioShell,
} from "../../src/components/studio/dashboard";
import { ProjectAssets } from "../../src/components/studio/project-assets";
import type { Payload } from "./types";
export function ProjectView({ payload }: { payload: Payload }) {
  const query = new URLSearchParams(window.location.search);
  const edit = query.get("edit"),
    create = query.get("create"),
    saved = query.get("saved");
  const projects = query.get("view") === "projects" || Boolean(edit || create),
    selected = edit;
  const project = payload.current,
    draft = project?.manifest,
    assets = payload.assets,
    data = payload.data;
  const storage = { kind: "Cloudflare" },
    canWrite = data.kind === "ready";
  const fields = [
    ["title", "Title", 120],
    ["subtitle", "Subtitle", 240],
    ["sector", "Sector", 100],
    ["projectType", "Project type", 100],
    ["summary", "Summary", 600],
    ["campaignObjective", "Campaign objective", 2000],
    ["targetAudience", "Target audience", 2000],
    ["creativeStrategy", "Creative strategy", 3000],
  ] as const;
  return (
    <StudioShell projects={projects}>
      <StudioDashboard
        data={data}
        projects={projects}
        canWrite={canWrite}
        development={storage?.kind === "development"}
      />
      {selected && !draft ? (
        <p role="status">This project is unavailable for draft editing.</p>
      ) : null}
      {canWrite && (create === "1" || draft) && (
        <section className="studio-section" aria-labelledby="studio-editor">
          <h2 id="studio-editor" tabIndex={-1}>
            {draft ? "Edit draft" : "New draft"}
          </h2>
          {saved === "1" ? <p role="status">Draft saved.</p> : null}
          <form className="studio-editor" method="post" action="/studio/drafts">
            {project && (
              <>
                <input type="hidden" name="slug" value={draft?.slug} />
                <input type="hidden" name="etag" value={project.etag} />
              </>
            )}
            {fields.map(([key, label, limit]) => (
              <label key={key}>
                {label}
                {limit > 240 ? (
                  <textarea
                    name={key}
                    maxLength={limit}
                    defaultValue={draft?.[key]}
                    required
                  />
                ) : (
                  <input
                    name={key}
                    maxLength={limit}
                    defaultValue={draft?.[key]}
                    required
                  />
                )}
              </label>
            ))}
            <label>
              Project status
              <select
                name="status"
                defaultValue={draft?.status ?? "independent"}
              >
                <option value="independent">Independent</option>
                <option value="commissioned">Commissioned</option>
              </select>
            </label>
            <label>
              Project type
              <select
                name="projectClass"
                defaultValue={draft?.projectClass ?? "portfolio"}
              >
                <option value="portfolio">Portfolio Project</option>
                <option value="client">Client Project — private</option>
              </select>
            </label>
            <label>
              Deliverables (one per line)
              <textarea
                name="deliverables"
                required
                defaultValue={draft?.deliverables.join("\n")}
              />
            </label>
            <label>
              Display order
              <input
                type="number"
                name="displayOrder"
                min="0"
                max="9999"
                required
                defaultValue={draft?.displayOrder ?? 10}
              />
            </label>
            <label className="studio-check">
              <input
                type="checkbox"
                name="featured"
                defaultChecked={draft?.featured}
              />{" "}
              Featured
            </label>
            {storage && (
              <label>
                Publication stage
                <select
                  name="publicationStatus"
                  defaultValue={draft?.publicationStatus ?? "draft"}
                >
                  <option value="draft">Draft</option>
                  <option value="ready">Ready to publish (private)</option>
                  <option disabled value="published">
                    Published — promotion disabled
                  </option>
                </select>
              </label>
            )}
            {draft && (
              <Link href={`/studio/preview/${draft.slug}`}>
                Preview saved project
              </Link>
            )}
            {assets ? (
              <fieldset>
                <legend>Media Library attachments</legend>
                <ProjectAssets
                  key={project?.etag ?? "new"}
                  assets={assets}
                  initial={draft?.assetReferences}
                  primary={draft?.primaryVideo}
                  photoDetails={draft?.photoDetails}
                />
              </fieldset>
            ) : (
              storage && (
                <p>
                  Media Library is unavailable. Existing attachments will be
                  preserved.
                </p>
              )
            )}
            <button className="button button--light">Save Project</button>
          </form>
        </section>
      )}
    </StudioShell>
  );
}
