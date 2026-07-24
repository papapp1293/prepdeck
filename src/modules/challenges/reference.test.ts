import { describe, expect, it } from "vitest";
import { rateLimiter } from "./library/rateLimiter";
import { commentTree } from "./library/commentTree";

/**
 * Reference implementations of both algorithm challenges. These prove the
 * expected values shipped in the test cases are actually achievable — if a
 * case were wrong, practicing against it would teach the wrong lesson.
 */

function solveRateLimiter(
  limit: number,
  windowMs: number,
  timestamps: number[],
): boolean[] {
  const allowed: number[] = [];
  let head = 0;
  return timestamps.map((t) => {
    while (head < allowed.length && allowed[head] <= t - windowMs) head++;
    if (allowed.length - head < limit) {
      allowed.push(t);
      return true;
    }
    return false;
  });
}

interface FlatComment {
  id: string;
  parentId: string | null;
  text: string;
  createdAt: number;
}
interface CommentNode extends FlatComment {
  replies: CommentNode[];
}

function solveCommentTree(comments: FlatComment[]): CommentNode[] {
  const byId = new Map<string, CommentNode>(
    comments.map((c) => [c.id, { ...c, replies: [] }]),
  );
  const roots: CommentNode[] = [];
  for (const comment of comments) {
    const node = byId.get(comment.id)!;
    const parent =
      comment.parentId !== null ? byId.get(comment.parentId) : undefined;
    if (parent) parent.replies.push(node);
    else roots.push(node);
  }
  const sortRec = (nodes: CommentNode[]) => {
    nodes.sort((a, b) => a.createdAt - b.createdAt);
    nodes.forEach((n) => sortRec(n.replies));
  };
  sortRec(roots);
  return roots;
}

describe("rate-limiter shipped cases are solvable", () => {
  for (const testCase of rateLimiter.testCases) {
    it(testCase.name, () => {
      const [limit, windowMs, timestamps] = JSON.parse(testCase.input) as [
        number,
        number,
        number[],
      ];
      const actual = solveRateLimiter(limit, windowMs, timestamps);
      expect(actual).toEqual(JSON.parse(testCase.expected));
    });
  }
});

describe("comment-tree shipped cases are solvable", () => {
  for (const testCase of commentTree.testCases) {
    it(testCase.name, () => {
      const [comments] = JSON.parse(testCase.input) as [FlatComment[]];
      const actual = solveCommentTree(comments);
      expect(actual).toEqual(JSON.parse(testCase.expected));
    });
  }
});
