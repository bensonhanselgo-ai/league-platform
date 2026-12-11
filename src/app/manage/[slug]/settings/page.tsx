import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert, PageHeader } from "@/components/ui/misc";
import { DEFAULT_SETTINGS } from "@/components/manage/league-schema";
import { ClassificationSettings, DangerZone, EligibilitySettings, IdentitySettings, PublishSettings, SettingsToggles, type RuleRow } from "@/components/manage/league-settings";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: PageProps<"/manage/[slug]/settings">) {
  const { slug } = await params;
  const { league, access, settings } = await requireStaff(slug);
  if (!access.isAdmin) {
    return (
      <>
        <PageHeader title="Settings" />
        <Alert variant="warning" title="League admins only">
          Ask a league admin to change branding, eligibility or publishing settings.
        </Alert>
      </>
    );
  }
  const supabase = await createClient();
  const [{ data: presets }, { data: rules }, { data: pending }] = await Promise.all([
    supabase.from("league_category_presets").select("key, label").order("sort_order"),
    supabase.from("eligibility_rules").select("*").eq("league_id", league.id).order("created_at"),
    supabase.from("player_eligibility").select("rule_id").eq("league_id", league.id).eq("status", "pending"),
  ]);
  const s = settings as Record<string, unknown>;
  return (
    <>
      <PageHeader title="Settings" description="Identity, league type, eligibility, rules and publishing." />
      <div className="grid gap-6">
        <PublishSettings slug={slug} status={league.status} />
        <IdentitySettings
          slug={slug}
          leagueId={league.id}
          initial={{
            name: league.name,
            organizerName: league.organizer_name,
            description: league.description,
            logoUrl: league.logo_url ?? "",
            coverUrl: league.cover_url ?? "",
            primaryColor: league.primary_color,
            secondaryColor: league.secondary_color,
            location: league.location,
            visibility: league.visibility,
          }}
        />
        <ClassificationSettings
          slug={slug}
          presets={presets ?? []}
          initial={{ categoryKey: league.category_key, categoryLabel: league.category_label, businessModel: league.business_model, sponsorshipEnabled: league.sponsorship_enabled, visibility: league.visibility }}
        />
        <EligibilitySettings
          slug={slug}
          rules={(rules ?? []).map<RuleRow>((r) => ({
            id: r.id,
            kind: r.kind as RuleRow["kind"],
            label: r.label,
            config: (r.config ?? {}) as Record<string, unknown>,
            requires_proof: r.requires_proof,
            enabled: r.enabled,
            pending: (pending ?? []).filter((p) => p.rule_id === r.id).length,
          }))}
        />
        <SettingsToggles
          slug={slug}
          initial={{
            requireWaiverBeforePlay: typeof s.requireWaiverBeforePlay === "boolean" ? s.requireWaiverBeforePlay : DEFAULT_SETTINGS.requireWaiverBeforePlay,
            captainsCanCreateTeams: typeof s.captainsCanCreateTeams === "boolean" ? s.captainsCanCreateTeams : DEFAULT_SETTINGS.captainsCanCreateTeams,
            publicShowsRosters: typeof s.publicShowsRosters === "boolean" ? s.publicShowsRosters : DEFAULT_SETTINGS.publicShowsRosters,
            publicShowsPlayerStats: typeof s.publicShowsPlayerStats === "boolean" ? s.publicShowsPlayerStats : DEFAULT_SETTINGS.publicShowsPlayerStats,
            scorekeepersCanFinalize: typeof s.scorekeepersCanFinalize === "boolean" ? s.scorekeepersCanFinalize : DEFAULT_SETTINGS.scorekeepersCanFinalize,
            minRestMinutes: typeof s.minRestMinutes === "number" ? s.minRestMinutes : DEFAULT_SETTINGS.minRestMinutes,
          }}
        />
        <DangerZone slug={slug} status={league.status} name={league.name} />
      </div>
    </>
  );
}
