"use client";
import { useEffect, useState } from "react";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from "@/components/ui";

type User = {
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "clinician" | "patient";
  is_active: boolean;
};

function roleTone(role: User["role"]): "accent" | "purple" | "neutral" {
  if (role === "admin") return "purple";
  if (role === "clinician") return "accent";
  return "neutral";
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<"clinician" | "patient" | "admin">("clinician");
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  async function load() {
    setErr(null);
    setLoading(true);
    try {
      const r = await fetch("/api/v1/auth/users");
      if (r.status === 403 || r.status === 401) {
        window.location.href = "/clinician";
        return;
      }
      if (!r.ok) throw new Error(await r.text());
      setUsers(await r.json());
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  async function toggle(u: User) {
    setErr(null);
    setBusyId(u.id);
    try {
      const r = await fetch("/api/v1/auth/users/" + u.id + "/toggle-active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      if (!r.ok) throw new Error(await r.text());
      const updated = await r.json();
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)));
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemove() {
    if (!deleteTarget) return;
    const u = deleteTarget;
    setDeleteTarget(null);
    setErr(null);
    setBusyId(u.id);
    try {
      const r = await fetch("/api/v1/auth/users/" + u.id, { method: "DELETE" });
      if (!r.ok) throw new Error(await r.text());
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      setMsg("Deleted user: " + u.email);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail,
          password: newPass,
          full_name: newName,
          role: newRole,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      setMsg("User created: " + newEmail);
      setNewEmail("");
      setNewPass("");
      setNewName("");
      setNewRole("clinician");
      setShowCreate(false);
      await load();
    } catch (e: any) {
      setErr("Create failed: " + (e?.message ?? String(e)));
    } finally {
      setCreating(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <ClinicalShell active="admin-users">
      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          title="User management"
          description="Admin-only. Create, activate, deactivate, or delete staff and patient accounts."
          actions={
            <Button variant="primary" icon="plus" onClick={() => setShowCreate(true)}>
              New user
            </Button>
          }
        />

        {msg && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-success-border bg-success-soft px-4 py-3 text-xs font-medium text-success">
            <span className="flex items-center gap-2">
              <Icon name="check-circle" className="w-4 h-4" />
              {msg}
            </span>
            <button
              type="button"
              onClick={() => setMsg(null)}
              className="rounded p-0.5 hover:bg-success/10"
              aria-label="Dismiss"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {err && <ErrorBanner message={err} onRetry={load} />}

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">Accounts</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                {users.length} user{users.length === 1 ? "" : "s"} registered
              </p>
            </div>
            <Badge mono>{users.length}</Badge>
          </div>

          {loading ? (
            <LoadingState label="Loading users..." />
          ) : users.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon="users"
                title="No users yet"
                description="Create the first account to get started."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    icon="plus"
                    onClick={() => setShowCreate(true)}
                  >
                    New user
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base min-w-[760px]">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-ink-muted">
                            {(u.full_name || u.email).slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-ink">
                              {u.full_name || "—"}
                            </div>
                            <div className="truncate text-[11px] text-ink-subtle">
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge tone={roleTone(u.role)} mono>
                          {u.role}
                        </Badge>
                      </td>
                      <td>
                        {u.is_active ? (
                          <Badge tone="success">Active</Badge>
                        ) : (
                          <Badge>Inactive</Badge>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === u.id}
                            loading={busyId === u.id}
                            onClick={() => toggle(u)}
                          >
                            {u.is_active ? "Deactivate" : "Activate"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="trash"
                            disabled={busyId === u.id}
                            onClick={() => setDeleteTarget(u)}
                            className="text-danger hover:bg-danger-soft hover:text-danger"
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <p className="text-xs text-ink-subtle">
          You cannot delete your own account or the last remaining admin.
        </p>
      </main>

      {/* Create user dialog */}
      <Dialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create user"
        description="Add a new clinician, patient, or admin account."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="create-user-form"
              loading={creating}
              disabled={creating}
            >
              {creating ? "Creating..." : "Create user"}
            </Button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={create} className="space-y-4">
          <div>
            <label className="label" htmlFor="new-email">
              Email
            </label>
            <input
              id="new-email"
              required
              type="email"
              placeholder="name@clinic.org"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="label" htmlFor="new-name">
              Full name
            </label>
            <input
              id="new-name"
              placeholder="Dr. Full Name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="input"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new-pass">
                Password
              </label>
              <input
                id="new-pass"
                required
                type="password"
                placeholder="Minimum 6 characters"
                minLength={6}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="new-role">
                Role
              </label>
              <select
                id="new-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as any)}
                className="select"
              >
                <option value="clinician">Clinician</option>
                <option value="patient">Patient</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>
        </form>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete user"
        description="This action cannot be undone."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" icon="trash" onClick={confirmRemove}>
              Delete user
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <p className="text-sm text-ink-muted">
            Permanently delete{" "}
            <span className="font-semibold text-ink">{deleteTarget.email}</span> (
            {deleteTarget.role})? This cannot be undone.
          </p>
        )}
      </Dialog>
    </ClinicalShell>
  );
}
