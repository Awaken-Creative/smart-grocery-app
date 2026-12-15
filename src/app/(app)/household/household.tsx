"use client";

import { Copy, LogOut, Mail, Settings2, UserPlus, Wallet, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, ErrorNote, Field, Input, PageHeader, SectionTitle, Select, Sheet, Spinner } from "@/components/ui";
import { Avatar } from "@/components/user-menu";
import { must, useLive } from "@/lib/data/use-live";
import { siteUrl } from "@/lib/env";
import { supabase } from "@/lib/supabase/client";
import type { HouseholdRole } from "@/lib/types";

const ROLE_LABEL: Record<HouseholdRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };

interface Invite { id: string; email: string | null; role: HouseholdRole; token: string; expires_at: string }

export function HouseholdPage() {
  const { household, role, userId, members, memberName, refresh, memberships, switchHousehold } = useApp();
  const toast = useToast();
  const router = useRouter();
  const isAdmin = role === "owner" || role === "admin";
  const invites = useLive(async () => isAdmin
    ? must(await supabase().from("household_invitations").select("id, email, role, token, expires_at").eq("household_id", household.id)
      .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false })) as Invite[]
    : [], [household.id, isAdmin]);
  const activity = useLive(async () => must(await supabase().from("household_activity").select("id, actor_id, summary, created_at")
    .eq("household_id", household.id).order("created_at", { ascending: false }).limit(15)) as { id: string; actor_id: string | null; summary: string; created_at: string }[],
  [household.id], { table: "household_activity", filter: `household_id=eq.${household.id}` });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "remove" | "leave"; userId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const owners = members.filter((m) => m.role === "owner").length;

  async function changeRole(target: string, newRole: HouseholdRole) {
    const { error } = await supabase().from("household_members").update({ role: newRole }).eq("household_id", household.id).eq("user_id", target);
    if (error) toast(error.message.includes("owner") ? "A household needs at least one owner." : error.message);
    else { toast("Role updated"); await refresh(); }
  }

  async function removeMember() {
    if (!confirm) return;
    setBusy(true);
    const { error } = await supabase().from("household_members").delete().eq("household_id", household.id).eq("user_id", confirm.userId);
    setBusy(false);
    if (error) { toast(error.message.includes("owner") ? "Make someone else an owner first." : error.message); return; }
    if (confirm.kind === "leave") {
      const other = memberships.find((m) => m.household.id !== household.id);
      toast(`You left ${household.name}`);
      setConfirm(null);
      if (other) await switchHousehold(other.household.id);
      else router.replace("/onboarding");
      return;
    }
    toast("Removed from household");
    setConfirm(null);
    await refresh();
  }

  async function revoke(id: string) {
    const { error } = await supabase().from("household_invitations").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) toast(error.message); else invites.reload();
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast("Link copied"); } catch { toast("Couldn't copy. Press and hold the link to copy it."); }
  }

  return (
    <div>
      <PageHeader title={household.name} subtitle={`${members.length} member${members.length === 1 ? "" : "s"} · sales tax ${Number(household.default_tax_rate)}%`}
        action={isAdmin ? <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)}><Settings2 className="h-4 w-4" /> Edit</Button> : undefined} />

      <div className="mb-5 grid grid-cols-2 gap-2">
        <Link href="/budget"><Card className="flex items-center gap-2 py-3.5 font-semibold"><Wallet className="h-5 w-5 text-brand" /> Budgets</Card></Link>
        <Link href="/settings"><Card className="flex items-center gap-2 py-3.5 font-semibold"><Settings2 className="h-5 w-5 text-brand" /> My preferences</Card></Link>
      </div>

      <SectionTitle action={isAdmin ? <Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="h-4 w-4" /> Invite</Button> : undefined}>Members</SectionTitle>
      <Card className="p-0">
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const me = m.user_id === userId;
            const canChange = isAdmin && !me && (role === "owner" || m.role !== "owner");
            return (
              <li key={m.user_id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={memberName(m.user_id)} url={m.profile?.avatar_url} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{memberName(m.user_id)}{me && <span className="font-normal text-muted"> (you)</span>}</p>
                  {canChange ? (
                    <Select aria-label={`Role for ${memberName(m.user_id)}`} className="mt-1 h-8 w-32 text-sm" value={m.role} onChange={(e) => changeRole(m.user_id, e.target.value as HouseholdRole)}>
                      {role === "owner" && <option value="owner">Owner</option>}
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                    </Select>
                  ) : <Badge tone={m.role === "member" ? "neutral" : "brand"}>{ROLE_LABEL[m.role]}</Badge>}
                </div>
                {me ? (
                  <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: "leave", userId })} disabled={m.role === "owner" && owners === 1 && members.length > 1}
                    title={m.role === "owner" && owners === 1 && members.length > 1 ? "Make someone else an owner before leaving" : undefined}><LogOut className="h-4 w-4" /> Leave</Button>
                ) : canChange ? (
                  <Button size="sm" variant="ghost" aria-label={`Remove ${memberName(m.user_id)}`} onClick={() => setConfirm({ kind: "remove", userId: m.user_id })}><X className="h-4 w-4" /></Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="mt-2 text-xs text-muted">Owners and admins manage members, shared budgets and household settings. Everyone can edit shared lists and recipes.</p>

      {isAdmin && (invites.data ?? []).length > 0 && (
        <>
          <SectionTitle>Pending invites</SectionTitle>
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {invites.data!.map((i) => (
                <li key={i.id} className="flex items-center gap-2 px-4 py-3">
                  <Mail className="h-4 w-4 text-muted" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{i.email ?? "Anyone with the link"}</p>
                    <p className="text-xs text-muted">{ROLE_LABEL[i.role]} · expires {new Date(i.expires_at).toLocaleDateString()}</p>
                  </div>
                  <Button size="icon" variant="ghost" aria-label="Copy invite link" onClick={() => copy(`${siteUrl()}/invite/${i.token}`)}><Copy className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Cancel invite" onClick={() => revoke(i.id)}><X className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <SectionTitle>Recent activity</SectionTitle>
      {activity.loading ? <Spinner /> : (activity.data ?? []).length === 0 ? <p className="text-sm text-muted">Nothing yet. Changes to shared lists show up here.</p> : (
        <ul className="flex flex-col gap-2 text-sm">
          {activity.data!.map((a) => (
            <li key={a.id} className="flex justify-between gap-3">
              <span><b>{memberName(a.actor_id)}</b> {a.summary}</span>
              <span className="shrink-0 text-muted">{new Date(a.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            </li>
          ))}
        </ul>
      )}

      <InviteSheet open={inviteOpen} onClose={() => { setInviteOpen(false); invites.reload(); }} isOwner={role === "owner"} onCopy={copy} />
      <EditHouseholdSheet open={editOpen} onClose={() => setEditOpen(false)} />
      <Sheet open={confirm != null} onClose={() => setConfirm(null)} title={confirm?.kind === "leave" ? `Leave ${household.name}?` : "Remove this member?"}
        footer={<div className="flex gap-2"><Button variant="secondary" block onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" block loading={busy} onClick={removeMember}>{confirm?.kind === "leave" ? "Leave" : "Remove"}</Button></div>}>
        <p className="text-muted">{confirm?.kind === "leave"
          ? "You'll lose access to this household's lists, recipes and budgets. Your own account and preferences stay."
          : `${confirm ? memberName(confirm.userId) : ""} will lose access to shared lists, recipes and budgets. Nothing they added is deleted.`}</p>
      </Sheet>
    </div>
  );
}

function InviteSheet({ open, onClose, isOwner, onCopy }: { open: boolean; onClose: () => void; isOwner: boolean; onCopy: (t: string) => void }) {
  const { household, userId } = useApp();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<HouseholdRole>("member");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true); setError(null);
    const { data, error: e } = await supabase().from("household_invitations")
      .insert({ household_id: household.id, email: email.trim().toLowerCase() || null, role, invited_by: userId }).select("token").single();
    setBusy(false);
    if (e) { setError(e.message); return; }
    setLink(`${siteUrl()}/invite/${data.token}`);
  }

  function close() { setEmail(""); setRole("member"); setLink(null); setError(null); onClose(); }
  const mailto = link ? `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(`Join ${household.name} on Cartwise`)}&body=${encodeURIComponent(`I'm using Cartwise for our groceries and meal plans. Join our household here:\n\n${link}\n\nThe link works for 7 days.`)}` : "";

  return (
    <Sheet open={open} onClose={close} title="Invite to household"
      footer={link
        ? <div className="flex gap-2"><Button variant="secondary" block onClick={() => onCopy(link)}><Copy className="h-4 w-4" /> Copy link</Button>{email.trim() && <a href={mailto} className="flex-1"><Button block><Mail className="h-4 w-4" /> Email it</Button></a>}</div>
        : <Button block onClick={create} loading={busy}>Create invite link</Button>}>
      {link ? (
        <div className="flex flex-col gap-2">
          <p className="text-muted">Send this link to the person you&apos;re inviting. It works for 7 days{email.trim() ? ` and only for ${email.trim()}` : ""}.</p>
          <p className="break-all rounded-2xl bg-surface-2 p-3 text-sm">{link}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Field label="Their email (optional)" hint="If you add it, only that email can use the link. Cartwise doesn't send the email for you.">{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />}</Field>
          <Field label="Role">{(id) => (
            <Select id={id} value={role} onChange={(e) => setRole(e.target.value as HouseholdRole)}>
              <option value="member">Member: shares lists, recipes and meal plans</option>
              <option value="admin">Admin: also manages members and shared budgets</option>
            </Select>
          )}</Field>
          {!isOwner && <p className="text-xs text-muted">Only owners can make someone an owner, after they join.</p>}
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      )}
    </Sheet>
  );
}

function EditHouseholdSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { household, refresh } = useApp();
  const [name, setName] = useState(household.name);
  const [tax, setTax] = useState(String(household.default_tax_rate));
  const [zip, setZip] = useState(household.zip_code ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true); setError(null);
    const { error: e } = await supabase().from("households").update({ name: name.trim(), default_tax_rate: Number(tax) || 0, zip_code: zip.trim() || null }).eq("id", household.id);
    setBusy(false);
    if (e) { setError(e.message); return; }
    await refresh();
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Household settings" footer={<Button block onClick={save} loading={busy}>Save</Button>}>
      <div className="flex flex-col gap-3">
        <Field label="Household name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
        <Field label="Default sales tax on taxable items (%)" hint="Most groceries aren't taxed. You mark taxable items while shopping.">{(id) => <Input id={id} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />}</Field>
        <Field label="ZIP code" hint="Used for the store list. Cartwise never reads your location without asking.">{(id) => <Input id={id} inputMode="numeric" value={zip} onChange={(e) => setZip(e.target.value)} maxLength={10} />}</Field>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  );
}
