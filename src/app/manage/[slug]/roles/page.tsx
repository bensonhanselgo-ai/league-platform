import type { Metadata } from "next";
import { MailPlus, ShieldCheck, Trash2 } from "lucide-react";
import { requireStaff, ROLE_LABELS } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { Alert, Avatar, EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton, CopyButton } from "@/components/manage/content/action-ui";
import { GrantRoleButton } from "@/components/manage/people/grant-role";
import { loadProfileNames } from "@/components/manage/people/load";
import { ADMIN_ONLY_ROLES, invitePath } from "@/lib/services/invitations";
import { cancelInvitation, grantRole, revokeRole } from "./actions";

export const metadata: Metadata = { title: "Roles & access" };

const ROLE_ORDER = ["league_admin", "tournament_organizer", "referee", "scorekeeper", "team_captain", "player"] as const;

export default async function RolesPage({ params }: PageProps<"/manage/[slug]/roles">) {
  const { slug } = await params;
  const { league, access, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const tz = league.timezone;
  const [{ data: roles }, { data: invites }, { data: teams }, { data: linkedPlayers }] = await Promise.all([
    supabase.from("league_roles").select("id, user_id, role, scope_sport_id, scope_team_id, created_at, granted_by").eq("league_id", league.id).order("created_at"),
    supabase.from("invitations").select("id, email, role, team_id, player_id, token, created_at, invited_by, players(display_name)").eq("league_id", league.id).is("accepted_at", null).order("created_at", { ascending: false }),
    supabase.from("teams").select("id, name").eq("league_id", league.id).order("name"),
    supabase.from("players").select("user_id, display_name").eq("league_id", league.id).not("user_id", "is", null),
  ]);
  const names = await loadProfileNames(supabase, [...(roles ?? []).flatMap((r) => [r.user_id, r.granted_by]), ...(invites ?? []).map((i) => i.invited_by), ...(linkedPlayers ?? []).map((p) => p.user_id)]);
  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const sportName = new Map(sports.map((s) => [s.id, s.name]));

  const byUser = new Map<string, NonNullable<typeof roles>>();
  for (const r of roles ?? []) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  const people = Array.from(byUser.entries())
    .map(([uid, grants]) => ({ uid, name: names.get(uid) ?? "Unknown user", grants: grants.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)) }))
    .sort((a, b) => ROLE_ORDER.indexOf(a.grants[0].role) - ROLE_ORDER.indexOf(b.grants[0].role) || a.name.localeCompare(b.name));

  const known = new Map<string, string>();
  for (const p of people) known.set(p.uid, p.name);
  for (const p of linkedPlayers ?? []) if (p.user_id && !known.has(p.user_id)) known.set(p.user_id, names.get(p.user_id) ?? p.display_name ?? "Player");
  const pickerPeople = Array.from(known.entries()).map(([id, label]) => ({ id, label, hint: byUser.has(id) ? byUser.get(id)!.map((g) => ROLE_LABELS[g.role]).join(", ") : "player" })).sort((a, b) => a.label.localeCompare(b.label));

  const scopeText = (g: { scope_sport_id: string | null; scope_team_id: string | null; role: string }) =>
    g.scope_team_id ? teamName.get(g.scope_team_id) ?? "team" : g.scope_sport_id ? sportName.get(g.scope_sport_id) ?? "sport" : g.role === "team_captain" ? "any team" : null;
  const canRevoke = (role: (typeof ROLE_ORDER)[number]) => access.isAdmin || !ADMIN_ONLY_ROLES.includes(role);

  return (
    <div className="grid gap-6">
      <PageHeader
        className="mb-0"
        title="Roles & access"
        description="Who can manage this league. Players get access by claiming their player profile."
        actions={<GrantRoleButton isAdmin={access.isAdmin} people={pickerPeople} sports={sports} teams={teams ?? []} action={grantRole.bind(null, slug)} />}
      />
      {!access.isAdmin ? <Alert>Only league admins can grant or revoke admin and organizer roles.</Alert> : null}
      {access.isOrgAdmin && !access.roles.some((r) => r.role === "league_admin") ? <Alert>You have admin access through the organization, which is not listed here.</Alert> : null}

      <Card>
        <CardHeader><CardTitle>People with roles</CardTitle><CardDescription>{people.length} people · {(roles ?? []).length} grants</CardDescription></CardHeader>
        <CardContent>
          {people.length ? (
            <ul className="grid gap-2">
              {people.map((p) => (
                <li key={p.uid} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center">
                  <span className="flex min-w-0 items-center gap-3 sm:w-64">
                    <Avatar name={p.name} size={32} />
                    <span className="truncate font-medium">{p.name}{p.uid === access.user?.id ? <span className="ml-1 text-xs text-muted-foreground">(you)</span> : null}</span>
                  </span>
                  <div className="flex flex-1 flex-wrap gap-2">
                    {p.grants.map((g) => (
                      <span key={g.id} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pl-2.5 pr-0.5 text-xs">
                        <span className="font-medium">{ROLE_LABELS[g.role]}</span>
                        {scopeText(g) ? <span className="text-muted-foreground">· {scopeText(g)}</span> : null}
                        <span className="text-muted-foreground" title={g.granted_by ? `Granted by ${names.get(g.granted_by) ?? "staff"}` : undefined}>· {formatDate(g.created_at, tz)}</span>
                        {canRevoke(g.role) ? (
                          <ActionButton
                            action={revokeRole.bind(null, slug, g.id)}
                            variant="ghost"
                            size="icon-sm"
                            className="size-6"
                            aria-label={`Revoke ${ROLE_LABELS[g.role]} from ${p.name}`}
                            confirm={{ title: `Revoke ${ROLE_LABELS[g.role]}?`, description: `${p.name} loses this access${scopeText(g) ? ` (${scopeText(g)})` : ""} immediately.`, confirmLabel: "Revoke", destructive: true }}
                          >
                            <Trash2 className="size-3" />
                          </ActionButton>
                        ) : <span className="w-1" />}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<ShieldCheck />} title="No role grants" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Pending invitations</CardTitle><CardDescription>Share the link; the invitation is accepted when the invited email signs in.</CardDescription></CardHeader>
        <CardContent>
          {invites?.length ? (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <THead><TR><TH>Email</TH><TH>Role</TH><TH>For</TH><TH>Invited</TH><TH className="text-right"><span className="sr-only">Actions</span></TH></TR></THead>
                <TBody>
                  {invites.map((i) => (
                    <TR key={i.id}>
                      <TD className="font-medium">{i.email}</TD>
                      <TD><Badge variant={ADMIN_ONLY_ROLES.includes(i.role) ? "brand" : "secondary"}>{ROLE_LABELS[i.role]}</Badge></TD>
                      <TD className="text-muted-foreground">{i.team_id ? teamName.get(i.team_id) : i.player_id ? `Claim: ${(i.players as { display_name: string | null } | null)?.display_name ?? "player"}` : "—"}</TD>
                      <TD className="text-muted-foreground">{formatDate(i.created_at, tz)}{i.invited_by ? ` · ${names.get(i.invited_by) ?? "staff"}` : ""}</TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          <CopyButton text={invitePath(i.token)} label="Copy" />
                          {canRevoke(i.role) ? (
                            <ActionButton action={cancelInvitation.bind(null, slug, i.id)} variant="ghost" size="sm" confirm={{ title: `Revoke the invitation for ${i.email}?`, description: "The link stops working.", confirmLabel: "Revoke", destructive: true }}>Revoke</ActionButton>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : (
            <EmptyState icon={<MailPlus />} title="No pending invitations" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
