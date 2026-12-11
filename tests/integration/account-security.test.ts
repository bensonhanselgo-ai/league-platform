/**
 * Account-level security: profile self-service without privilege escalation,
 * avatar uploads under users/{uid}/, and league-scoped announcement links.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, makeUser, must, uniq } from "./helpers";

let user: Awaited<ReturnType<typeof makeUser>>;
let other: Awaited<ReturnType<typeof makeUser>>;

beforeAll(async () => {
  user = await makeUser("Profile Owner");
  other = await makeUser("Profile Other");
});

describe("profiles", () => {
  it("lets a user edit their own name", async () => {
    const rows = must(await user.client.from("profiles").update({ display_name: "Owner D." }).eq("id", user.id).select("display_name"));
    expect(rows[0].display_name).toBe("Owner D.");
  });

  it("refuses self-promotion to super admin", async () => {
    const { error } = await user.client.from("profiles").update({ is_super_admin: true }).eq("id", user.id);
    expect(error?.message).toMatch(/cannot be changed/);
    const row = must(await admin.from("profiles").select("is_super_admin").eq("id", user.id).single());
    expect(row.is_super_admin).toBe(false);
  });

  it("cannot edit someone else's profile", async () => {
    const rows = must(await user.client.from("profiles").update({ display_name: "Hacked" }).eq("id", other.id).select("id"));
    expect(rows).toHaveLength(0);
  });
});

describe("storage", () => {
  const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });

  it("allows uploads to the user's own users/ folder only", async () => {
    const own = await user.client.storage.from("public-assets").upload(`users/${user.id}/avatar.png`, png(), { upsert: true });
    expect(own.error).toBeNull();
    const foreign = await user.client.storage.from("public-assets").upload(`users/${other.id}/avatar.png`, png(), { upsert: true });
    expect(foreign.error).not.toBeNull();
    const junk = await user.client.storage.from("public-assets").upload(`not-a-league/x.png`, png(), { upsert: true });
    expect(junk.error).not.toBeNull();
    await admin.storage.from("public-assets").remove([`users/${user.id}/avatar.png`]);
  });
});

describe("announcement notifications", () => {
  it("link to the league portal", async () => {
    const leagueId = must(
      await user.client.rpc("create_league", {
        p: { name: uniq("Notify League"), category_key: "community", category_label: "Community", publish: true, sports: [{ sport_key: "basketball", name: "Basketball" }] },
      }),
    ) as string;
    const league = must(await admin.from("leagues").select("slug, organization_id").eq("id", leagueId).single());
    must(await admin.from("players").insert({ league_id: leagueId, organization_id: league.organization_id, first_name: "Other", last_name: "P", user_id: other.id }).select("id"));
    const ann = must(
      await user.client
        .from("announcements")
        .insert({ league_id: leagueId, organization_id: league.organization_id, title: "Hello", body: "Welcome", scope: "league", published_at: new Date().toISOString(), created_by: user.id })
        .select("id")
        .single(),
    );
    const notes = must(await other.client.from("notifications").select("link").eq("league_id", leagueId));
    expect(notes.map((n) => n.link)).toContain(`/l/${league.slug}/announcements#${ann.id}`);
  });
});

describe("invitations and signatures", () => {
  let leagueId: string, orgId: string, organizer: Awaited<ReturnType<typeof makeUser>>, playerId: string, sigId: string;

  beforeAll(async () => {
    organizer = await makeUser("Plain Organizer");
    leagueId = must(
      await user.client.rpc("create_league", {
        p: {
          name: uniq("Guard League"), category_key: "community", category_label: "Community", publish: true,
          sports: [{ sport_key: "basketball", name: "Basketball" }],
          documents: [{ kind: "waiver", title: "Waiver", body: "Text.", required: true }],
        },
      }),
    ) as string;
    orgId = must(await admin.from("leagues").select("organization_id").eq("id", leagueId).single()).organization_id;
    must(await admin.from("league_roles").insert({ organization_id: orgId, league_id: leagueId, user_id: organizer.id, role: "tournament_organizer" }).select("id"));
    playerId = must(await admin.from("players").insert({ league_id: leagueId, organization_id: orgId, first_name: "Sig", last_name: "Ner", user_id: other.id }).select("id").single()).id;
    const tpl = must(await admin.from("document_templates").select("id").eq("league_id", leagueId).single()).id;
    must(await other.client.rpc("sign_document", { p_template: tpl, p_player: playerId, p_method: "typed", p_signature: "Sig Ner", p_signer_name: "Sig Ner", p_consents: { read: true, agree: true, privacy: true, electronic: true } }));
    sigId = must(await admin.from("document_signatures").select("id").eq("player_id", playerId).single()).id;
  });

  it("an organizer cannot invite a league admin, but can invite a scorekeeper", async () => {
    const bad = await organizer.client.from("invitations").insert({ organization_id: orgId, league_id: leagueId, email: "x@test.local", role: "league_admin", invited_by: organizer.id });
    expect(bad.error).not.toBeNull();
    const ok = await organizer.client.from("invitations").insert({ organization_id: orgId, league_id: leagueId, email: "y@test.local", role: "scorekeeper", invited_by: organizer.id });
    expect(ok.error).toBeNull();
  });

  it("a league admin can invite an organizer", async () => {
    const ok = await user.client.from("invitations").insert({ organization_id: orgId, league_id: leagueId, email: "z@test.local", role: "tournament_organizer", invited_by: user.id });
    expect(ok.error).toBeNull();
  });

  it("staff can revoke but not alter a signature", async () => {
    const tamper = await user.client.from("document_signatures").update({ signature_data: "forged" }).eq("id", sigId);
    expect(tamper.error?.message).toMatch(/cannot be altered/);
    const revoke = await user.client.from("document_signatures").update({ revoked_at: new Date().toISOString() }).eq("id", sigId).select("revoked_at");
    expect(revoke.error).toBeNull();
    expect(revoke.data?.[0]?.revoked_at).toBeTruthy();
  });
});
