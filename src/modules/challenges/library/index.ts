import type { Challenge } from "@/lib/schema/challenge";
import { flightDesk } from "./flightDesk";
import { opsDashboard } from "./opsDashboard";
import { caseTriage } from "./caseTriage";
import { rateLimiter } from "./rateLimiter";
import { commentTree } from "./commentTree";

/** Curated, in-repo challenges. Generated ones live in IndexedDB. */
export const CHALLENGE_LIBRARY: Challenge[] = [
  flightDesk,
  opsDashboard,
  caseTriage,
  rateLimiter,
  commentTree,
];
