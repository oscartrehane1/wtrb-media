# Dear Evan Hansen — approved portfolio project

Owner explicitly confirmed publication rights and authorised the two promotional films and posters on 1 December 2026. `dearEvanHansenMediaApproved` is true. The full-length performance recording remains private and has no public reference.

Public page: `/work/dear-evan-hansen-2026`. Existing `/work/oslo-before-the-winter` is unchanged.

Existing private Blob assets (no uploads/replacements performed by this release):

- projects/dear-evan-hansen-2026/vertical-01.mp4 — Production Recap, primary, 9:16.
- projects/dear-evan-hansen-2026/vertical-01.jpg — primary cover/poster.
- projects/dear-evan-hansen-2026/vertical-02.mp4 — Final Performance Promo, 9:16.
- projects/dear-evan-hansen-2026/vertical-02.jpg — secondary poster.

Approved editorial metadata is maintained in `src/content/dear-evan-hansen.ts`. `getEditorialProject` feeds that metadata into the existing bounded project-scoped Blob discovery; no remote project.json upload is required for this editorial entry. Other projects retain their existing manifest publication rules. The scoped media route uses the same approved metadata and existing MIME/range-serving helpers.

Optional landscape-01.mp4, landscape-02.mp4 and matching JPG/WebP posters remain supported when uploaded to the same namespace; absence produces no empty player. Production Recap remains the explicit primary film even when landscape assets are added.

Reusable portrait-led cards place native artwork beside concise information on desktop and stack on mobile. Landscape-led cards preserve cinematic artwork. Each card has one project interaction, with film selection and editorial context in the existing overlay; the standalone case-study page remains available.

The release excludes unfinished Studio, local preview, authentication and AWS work. It does not change Blob environment grants, contact configuration, DNS or storage credentials. Content remains typed and portable for a future WordPress migration.
