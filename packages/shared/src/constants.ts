/** The rating scale (DESIGN.md §4.8): 25 is the floor, a typical adult is 60, 90+ is elite. */
export const RATING_MIN = 25;
export const RATING_MAX = 100;
/** A typical adult of the player's age; where a rating starts with nothing to go on. */
export const RATING_TYPICAL = 60;

/** Levels allowed below Overall: Category (1) → Attribute (2) → Sub-attribute (3). */
export const MAX_RATING_DEPTH = 3;

export const MAX_TREE_NODES = 80;
export const MAX_NODE_NAME_LENGTH = 40;
export const MAX_NODE_DESCRIPTION_LENGTH = 200;

/** 2K-style value tiers, lowest first. `min` is inclusive. */
export const RATING_TIERS = [
  { key: "red", min: RATING_MIN, label: "Developing" },
  { key: "orange", min: 50, label: "Solid" },
  { key: "yellow", min: 70, label: "Strong" },
  { key: "green", min: 80, label: "All-Star" },
  { key: "purple", min: 90, label: "Elite" },
] as const;

export type RatingTierKey = (typeof RATING_TIERS)[number]["key"];

/** Sibling weights use a 1–10 importance scale; roll-ups normalize them. */
export const IMPORTANCE_MIN = 1;
export const IMPORTANCE_MAX = 10;
export const DEFAULT_IMPORTANCE = 5;
