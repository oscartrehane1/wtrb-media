import type { ProjectManifest } from "../../src/lib/project-manifest";
import type { Gallery } from "../../src/lib/studio-galleries";
import type { studioDashboard } from "../../src/lib/studio-dashboard";
import type { parseStudioAsset } from "../../src/lib/studio-assets";
export type Payload = {
  authenticated: boolean;
  current: { manifest: ProjectManifest; etag: string } | null;
  data: Awaited<ReturnType<typeof studioDashboard>>;
  assets: (NonNullable<ReturnType<typeof parseStudioAsset>> & {
    size: number;
    uploadedAt: string;
    displayName: string;
    revision: string;
    width?: number;
    height?: number;
  })[];
  galleries: { gallery: Gallery; revision: string }[];
};
