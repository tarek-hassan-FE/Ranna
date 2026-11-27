import { branchHeader } from "../../lib/branches";

export function currentBranch() {
  return new URLSearchParams(location.search).get("branch");
}

export function withBranch(path: string) {
  const url = new URL(path, location.origin);
  const branch = currentBranch();
  if (branch) url.searchParams.set("branch", branch);
  return url.pathname + url.search;
}

export function branchFetch(path: string, options: RequestInit = {}, branch = currentBranch()) {
  if (!branch || path.startsWith("/api/ticket?")) return fetch(path, options);
  const headers = new Headers(options.headers);
  headers.set(branchHeader, branch);
  return fetch(path, { ...options, headers });
}

export function openBranch(id: string) {
  const url = new URL(location.href);
  url.searchParams.set("branch", id);
  if (url.searchParams.get("view") === "setup") url.searchParams.set("view", "overview");
  location.assign(url);
}
