import "server-only";
import type { Metadata } from "next";
import { findLeague } from "./queries";

/** `generateMetadata` helper for portal pages: "<Page> · <League>". */
export async function portalMetadata(params: Promise<{ slug: string }>, page?: string, description?: string): Promise<Metadata> {
  const { slug } = await params;
  const league = await findLeague(slug);
  if (!league) return { title: "League not found" };
  return {
    title: page ? `${page} · ${league.name}` : league.name,
    description: description ?? (league.description || `${league.name} — schedule, standings, results and stats.`),
    openGraph: league.cover_url ? { images: [league.cover_url] } : undefined,
  };
}
