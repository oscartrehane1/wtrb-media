# WtRB Media — exact R2 upload checklist

Inspected Cloudflare dashboard on 2 December 2026. **Use the existing bucket `wtrb-media-public-production` for the approved website assets below.** Its public development URL is disabled and no custom domain is assigned. Uploading here currently does not make an object publicly accessible. Do not enable public access until the bucket contains only approved material and the media delivery configuration is reviewed.

The dashboard lists both hero files and all four Oslo deliverables. **Do not upload duplicates or convert the existing JPG filenames to `.webp` by renaming them.** The account currently has only this bucket; no private bucket has been created or verified. Restricted originals/full-show footage must stay outside it.

| Project | Asset description | Orientation | Exact filename | Exact R2 object path | Destination bucket | Format | Visibility | Upload / verification status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hero | Desktop background montage | Desktop; actual dimensions pending | `hero-desktop.mp4` | `hero/hero-desktop.mp4` | `wtrb-media-public-production` | MP4, `video/mp4` | Approved public derivative | **EXISTS**, dashboard 196.91 MB; playback/ranges/duration not yet verified |
| Hero | Mobile background montage | Mobile; actual dimensions pending | `hero-mobile.mp4` | `hero/hero-mobile.mp4` | `wtrb-media-public-production` | MP4, `video/mp4` | Approved public derivative | **EXISTS**, dashboard 196.91 MB; separate crop/encoding/playback not yet verified |
| Oslo | Horizontal film | 16:9 (existing editorial confirmation) | `horizontal-01.mp4` | `portfolio/oslo-2026/horizontal-01.mp4` | `wtrb-media-public-production` | MP4, `video/mp4` | Approved independent concept | **EXISTS**, dashboard 122.48 MB; playback/ranges pending |
| Oslo | Horizontal poster | Match film | `horizontal-01.jpg` | `portfolio/oslo-2026/horizontal-01.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved public poster | **EXISTS**, dashboard 6.95 MB; needs a smaller web derivative or recompression |
| Oslo | Vertical film | 9:16 | `vertical-01.mp4` | `portfolio/oslo-2026/vertical-01.mp4` | `wtrb-media-public-production` | MP4, `video/mp4` | Approved independent concept | **EXISTS**, dashboard 40.11 MB; playback/ranges pending |
| Oslo | Vertical poster | Match film | `vertical-01.jpg` | `portfolio/oslo-2026/vertical-01.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved public poster | **EXISTS**, dashboard 568.23 kB; image dimensions pending |
| Dear Evan Hansen | Production Recap — first film | 9:16 | `vertical-01.mp4` | `portfolio/dear-evan-hansen-2026/vertical-01.mp4` | `wtrb-media-public-production` | MP4, `video/mp4` | Approved promo only; live project gate | **UPLOAD REQUIRED**; no object seen in complete bucket listing |
| Dear Evan Hansen | Production Recap poster | Match film | `vertical-01.jpg` | `portfolio/dear-evan-hansen-2026/vertical-01.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved promo poster | **UPLOAD REQUIRED**; JPG preserves actual repository filename/type |
| Dear Evan Hansen | Final Performance Promo — second film | 9:16 | `vertical-02.mp4` | `portfolio/dear-evan-hansen-2026/vertical-02.mp4` | `wtrb-media-public-production` | MP4, `video/mp4` | Approved promo only; live project gate | **UPLOAD REQUIRED** |
| Dear Evan Hansen | Final Performance Promo poster | Match film | `vertical-02.jpg` | `portfolio/dear-evan-hansen-2026/vertical-02.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved promo poster | **UPLOAD REQUIRED** |
| Photography | Craghoppers | Portrait, 3448 × 4592 source | `craghoppers-1.jpg` | `projects/photography/craghoppers-1.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved; independent creative work | **UPLOAD REQUIRED**; prepare optimised export, retain original separately |
| Photography | Boys Get Sad Too | Landscape, 4592 × 3448 source | `clothing-brand-1.jpg` | `projects/photography/clothing-brand-1.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved; independent/not endorsed disclaimer retained | **UPLOAD REQUIRED**; prepare optimised export |
| Photography | Arboriculture Competition | Portrait, 2584 × 4592 source | `arboriculture-comp-1.jpg` | `projects/photography/arboriculture-comp-1.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Approved event photograph | **UPLOAD REQUIRED**; prepare optimised export |
| Hero | Optional poster extracted from owned montage | Landscape | `hero-poster.jpg` | `hero/hero-poster.jpg` | `wtrb-media-public-production` | JPEG, `image/jpeg` | Public background fallback | **OPTIONAL EXPORT**; designed no-media fallback already works without it |

## Your upload steps

1. Cloudflare dashboard → **Storage & databases → R2 Object Storage → wtrb-media-public-production → Objects**.
2. Keep both existing `hero/` paths. Both are about 197 MB for a ~23-second loop: retain originals locally, and prepare smaller desktop/mobile encodes before replacing either. Do not assume the equal file sizes prove the correct mobile crop.
3. Oslo is already uploaded under the correct `portfolio/oslo-2026/` folder. Keep its JPG poster filenames. Do not add `.webp` duplicates solely to match an earlier proposal.
4. Create/open `portfolio/dear-evan-hansen-2026/` and upload only the four named promotional files. Never upload the full-show recording, cast-viewing version or future unapproved deliverables into this bucket.
5. Create/open `projects/photography/` and upload the three named optimised JPGs. Preserve true JPEG encoding; source originals around 10–14 MB should remain local/private.
6. Optional: upload `hero/hero-poster.jpg`. No stock replacement is needed.
7. For each upload confirm the exact object key and MIME shown in the table. Leave visibility settings unchanged. Mark completion only after bytes, dimensions, player behaviour and rights gates pass verification.

Recommended exports: H.264 MP4 with AAC if sound is needed, `yuv420p`, web/fast-start metadata. Hero desktop 1920px wide at roughly 4–8 Mbps (about 12–23 MB for 23 seconds); mobile 720–1080px appropriate crop at roughly 2–4 Mbps (about 6–12 MB). These are targets, not proof of current quality or duration. Portfolio preserve original aspect ratio; typically 1080p, quality-led 6–12 Mbps. Posters generally 100–400 kB; avoid a 7 MB thumbnail. Gallery images use pre-generated widths 640/1280/1920; retain an approximately 2400px high-quality lightbox derivative, usually under 1–2 MB when quality permits. No paid image transformations are required.

The six observed nonempty objects total approximately **563.93 MB** using rounded dashboard labels. The account usage metric still displayed **393.81 MB** and appears not to have caught up with the Oslo uploads. Neither figure is an exact-byte reconciliation. Exact bytes/checksums and all private/other-account usage remain pending authenticated API verification.

No old flat `portfolio/oslo-before-the-winter.mp4` object or old `projects/dear-evan-hansen-2026/` objects appeared in the inspected public bucket. Nothing was deleted. No photography/DEH uploads or existing public delivery URLs are claimed verified.
