import type { PhotographyItem } from "@/types/media";

/** Exact, owner-approved public photographs; never expose arbitrary Blob paths. */
export const photographyFilenames: readonly string[] = ["craghoppers-1.jpg", "clothing-brand-1.jpg", "arboriculture-comp-1.jpg"];

export const photographyItems: PhotographyItem[] = [
  {
    id: "craghoppers",
    src: "/api/photography/craghoppers-1.jpg",
    caption: "Craghoppers",
    category: "Outdoor Brand Photography",
    independent: true,
    alt: "People gathered around fire bowls in a sunlit field beside a Craghoppers flag.",
    width: 3448,
    height: 4592,
  },
  {
    id: "boys-get-sad-too",
    src: "/api/photography/clothing-brand-1.jpg",
    caption: "Boys Get Sad Too",
    category: "Brand & Lifestyle Photography",
    independent: true,
    description: "An independent creative piece celebrating a brand whose message of open conversations around men's mental health reflects our belief in meaningful storytelling. This photograph was not commissioned or endorsed by the brand.",
    alt: "A person wearing a Boys Get Sad Too T-shirt looks out over the sea from a golden coastal path.",
    width: 4592,
    height: 3448,
  },
  {
    id: "arboriculture-competition",
    src: "/api/photography/arboriculture-comp-1.jpg",
    caption: "Arboriculture Competition",
    category: "Event Photography",
    alt: "A competitor in a helmet and climbing harness suspended among autumn branches during an arboriculture competition.",
    width: 2584,
    height: 4592,
  },
];
