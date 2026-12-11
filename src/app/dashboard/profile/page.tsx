import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, Globe2, Lock } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Alert, Avatar, PageHeader } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { Badge } from "@/components/ui/badge";
import { ActionForm } from "@/components/dashboard/action-form";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { updateAccount, updatePlayerProfile, updatePrivate } from "./actions";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const user = await requireUser("/dashboard/profile");
  const supabase = await createClient();
  const [{ data: priv }, { data: players }] = await Promise.all([
    supabase.from("profile_private").select("phone, birth_date, emergency_contact").eq("profile_id", user.id).maybeSingle(),
    supabase.from("players").select("id, league_id, first_name, last_name, bio, position, jersey_number, photo_url, is_public, gender, graduation_batch, league:leagues(name, slug)").eq("user_id", user.id).order("created_at"),
  ]);
  const leagueIds = (players ?? []).map((p) => p.league_id);
  const { data: rules } = leagueIds.length
    ? await supabase.from("eligibility_rules").select("league_id, kind").in("league_id", leagueIds).eq("enabled", true).in("kind", ["alumni", "graduation_batch"])
    : { data: [] };
  const batchLeagues = new Set((rules ?? []).map((r) => r.league_id));
  const p = user.profile;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Dashboard</Link>
        <PageHeader title="My profile" description={user.email} />

        <Alert className="mb-6" title="What others can see">
          <span className="block">
            <Globe2 className="mr-1 inline size-3.5" /> <strong>Public</strong> (when a league shows rosters and your player profile is public): name, photo, jersey number, position, bio and — in alumni leagues — graduation batch.
          </span>
          <span className="mt-1 block">
            <Lock className="mr-1 inline size-3.5" /> <strong>Private</strong>: email, phone, birth date, emergency contact, ID numbers, eligibility evidence and signatures. Only you and league staff see them; your captains only see contact details and whether you are cleared to play.
          </span>
        </Alert>

        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
              <CardDescription>Your name and photo across the platform.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={updateAccount} className="grid gap-4">
                <div className="flex items-center gap-4">
                  <Avatar name={p?.full_name || user.email} src={p?.avatar_url} size={64} />
                  <div className="grid flex-1 gap-1.5">
                    <Field label="Photo" htmlFor="avatar" hint="PNG, JPG or WebP up to 5 MB">
                      <Input id="avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
                    </Field>
                    {p?.avatar_url && (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground"><Checkbox name="remove_avatar" /> Remove current photo</label>
                    )}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" htmlFor="full_name"><Input id="full_name" name="full_name" defaultValue={p?.full_name ?? ""} required autoComplete="name" /></Field>
                  <Field label="Display name" htmlFor="display_name" hint="Optional — shown instead of your full name"><Input id="display_name" name="display_name" defaultValue={p?.display_name ?? ""} /></Field>
                </div>
                <div><SubmitButton pendingText="Saving…">Save account</SubmitButton></div>
              </ActionForm>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Lock className="size-4" /> Private details</CardTitle>
              <CardDescription>Never shown publicly. Used by league administrators for contact, safety and age verification.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={updatePrivate} className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Mobile number" htmlFor="phone"><Input id="phone" name="phone" type="tel" defaultValue={priv?.phone ?? ""} autoComplete="tel" placeholder="+63 9xx xxx xxxx" /></Field>
                  <Field label="Birth date" htmlFor="birth_date"><Input id="birth_date" name="birth_date" type="date" defaultValue={priv?.birth_date ?? ""} /></Field>
                </div>
                <Field label="Emergency contact" htmlFor="emergency_contact" hint="Name, relationship and number"><Input id="emergency_contact" name="emergency_contact" defaultValue={priv?.emergency_contact ?? ""} /></Field>
                <div><SubmitButton pendingText="Saving…">Save private details</SubmitButton></div>
              </ActionForm>
            </CardContent>
          </Card>

          {(players ?? []).map((pl) => (
            <Card key={pl.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  Player profile · {pl.league?.name ?? "League"}
                  {pl.is_public ? <Badge variant="success"><Eye className="size-3" /> Public</Badge> : <Badge variant="outline"><EyeOff className="size-3" /> Hidden</Badge>}
                </CardTitle>
                <CardDescription>Your identity in this league. Shown on rosters, box scores and leaderboards.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={updatePlayerProfile} className="grid gap-4">
                  <input type="hidden" name="player_id" value={pl.id} />
                  <div className="flex items-center gap-4">
                    <Avatar name={`${pl.first_name} ${pl.last_name}`} src={pl.photo_url} size={56} className="rounded-xl" />
                    <Field label="Player photo" htmlFor={`photo-${pl.id}`} className="flex-1"><Input id={`photo-${pl.id}`} name="photo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" /></Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="First name" htmlFor={`fn-${pl.id}`}><Input id={`fn-${pl.id}`} name="first_name" defaultValue={pl.first_name} required /></Field>
                    <Field label="Last name" htmlFor={`ln-${pl.id}`}><Input id={`ln-${pl.id}`} name="last_name" defaultValue={pl.last_name} required /></Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Jersey #" htmlFor={`j-${pl.id}`}><Input id={`j-${pl.id}`} name="jersey_number" defaultValue={pl.jersey_number ?? ""} maxLength={4} inputMode="numeric" /></Field>
                    <Field label="Position" htmlFor={`pos-${pl.id}`}><Input id={`pos-${pl.id}`} name="position" defaultValue={pl.position ?? ""} placeholder="e.g. Guard" /></Field>
                    <Field label="Gender" htmlFor={`g-${pl.id}`} hint="Used for divisions & mixed doubles">
                      <Select id={`g-${pl.id}`} name="gender" defaultValue={pl.gender ?? ""}>
                        <option value="">Prefer not to say</option>
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                      </Select>
                    </Field>
                  </div>
                  {batchLeagues.has(pl.league_id) && (
                    <Field label="Graduation batch" htmlFor={`b-${pl.id}`} hint="Shown publicly in alumni leagues"><Input id={`b-${pl.id}`} name="graduation_batch" type="number" min={1900} max={2100} defaultValue={pl.graduation_batch ?? ""} /></Field>
                  )}
                  <Field label="Bio" htmlFor={`bio-${pl.id}`}><Textarea id={`bio-${pl.id}`} name="bio" defaultValue={pl.bio} maxLength={1000} rows={3} /></Field>
                  <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                    <Checkbox name="is_public" defaultChecked={pl.is_public} className="mt-0.5" />
                    <span>
                      <span className="font-medium">Show my player profile publicly</span>
                      <span className="block text-muted-foreground">When off, only league members see your name on rosters and stats. Private details are never public either way.</span>
                    </span>
                  </label>
                  <div><SubmitButton pendingText="Saving…">Save player profile</SubmitButton></div>
                </ActionForm>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}
