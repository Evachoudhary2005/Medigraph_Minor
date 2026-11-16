"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { login, getUser } from "@/lib/auth";

type PortalRole = "doctor" | "patient" | "clinic";

export default function LoginPage() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<PortalRole>("doctor");

  // Form states per role
  const [username, setUsername] = useState("doctor");
  const [password, setPassword] = useState("doctor");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function handleTabChange(role: PortalRole) {
    setSelectedRole(role);
    setErr(null);
    if (role === "doctor") {
      setUsername("doctor");
      setPassword("doctor");
    } else if (role === "patient") {
      setUsername("SYN-069");
      setPassword("SYN-069");
    } else if (role === "clinic") {
      setUsername("clinic");
      setPassword("clinic");
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);

    const res = await login(username.trim(), password.trim());
    if (res.ok) {
      const user = getUser();
      if (user?.role === "patient") {
        const targetPid = user.patient_id || (user.id && user.id.length > 20 ? user.id : username.trim());
        router.push(`/patient/${targetPid}`);
      } else if (user?.role === "clinician") {
        router.push("/clinician");
      } else if (user?.role === "admin") {
        router.push("/clinic");
      } else {
        router.push("/");
      }
    } else {
      setErr(
        res.error?.includes("invalid credentials")
          ? "Invalid username/ID or password. Please verify your credentials."
          : `Login failed: ${res.error || "Unknown error"}`
      );
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 space-y-6">
        
        {/* Header Branding */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 text-white flex items-center justify-center font-bold text-xl mx-auto shadow-md shadow-blue-500/25">
            M
          </div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            MediGraph Portal Access
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select your portal below. Each dashboard is completely isolated by role.
          </p>
        </div>

        {/* 3 Role Selection Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
          <button
            type="button"
            onClick={() => handleTabChange("doctor")}
            className={`py-2 px-1 rounded-xl transition-all flex flex-col items-center gap-1 ${
              selectedRole === "doctor"
                ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm font-bold"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <span className="text-base">🩺</span>
            <span>Doctor</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("patient")}
            className={`py-2 px-1 rounded-xl transition-all flex flex-col items-center gap-1 ${
              selectedRole === "patient"
                ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm font-bold"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <span className="text-base">👤</span>
            <span>Patient</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("clinic")}
            className={`py-2 px-1 rounded-xl transition-all flex flex-col items-center gap-1 ${
              selectedRole === "clinic"
                ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm font-bold"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <span className="text-base">🏥</span>
            <span>Clinic Hub</span>
          </button>
        </div>

        {/* Role Description Card */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs">
          {selectedRole === "doctor" && (
            <div className="space-y-1">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <span>🩺</span>
                <span>Doctor Cockpit Access</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-relaxed">
                Default Doctor username: <strong className="text-slate-700 dark:text-slate-300">doctor</strong> (Password: <strong className="text-slate-700 dark:text-slate-300">doctor</strong>).
                Doctor accounts exclusively access clinical records and decision support.
              </p>
            </div>
          )}

          {selectedRole === "patient" && (
            <div className="space-y-1">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <span>👤</span>
                <span>Patient Health Portal</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-relaxed">
                Your Patient ID is your password: e.g. ID: <strong className="text-slate-700 dark:text-slate-300 font-mono">SYN-069</strong> (Password: <strong className="text-slate-700 dark:text-slate-300 font-mono">SYN-069</strong>).
                Patients can only view their own care plan, prescriptions, and lab tests.
              </p>
            </div>
          )}

          {selectedRole === "clinic" && (
            <div className="space-y-1">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <span>🏥</span>
                <span>Clinic Operations Hub</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-relaxed">
                Default Staff login: <strong className="text-slate-700 dark:text-slate-300">clinic</strong> (Password: <strong className="text-slate-700 dark:text-slate-300">clinic</strong>).
                Access hospital-wide OPD queues, document ingestion, and compliance audit logs.
              </p>
            </div>
          )}
        </div>

        {/* Login Form */}
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {selectedRole === "patient" ? "Patient ID" : "Username / ID"}
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={selectedRole === "patient" ? "e.g. SYN-069" : "e.g. doctor"}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              {selectedRole === "patient" && (
                <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                  Same as Patient ID
                </span>
              )}
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>

          {err && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {err}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md shadow-blue-500/25 transition-all disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Signing in...
              </span>
            ) : selectedRole === "doctor" ? (
              "Sign In to Doctor Cockpit →"
            ) : selectedRole === "patient" ? (
              "Access My Health Portal →"
            ) : (
              "Enter Clinic Operations Hub →"
            )}
          </button>
        </form>

        {/* Quick Click-to-Fill Demo Helpers */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
            Quick One-Click Sign In:
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                handleTabChange("doctor");
                setUsername("doctor");
                setPassword("doctor");
              }}
              className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 text-left transition-colors"
            >
              <div className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Doctor</div>
              <div className="text-[9px] font-mono text-slate-500">doctor/doctor</div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleTabChange("patient");
                setUsername("SYN-069");
                setPassword("SYN-069");
              }}
              className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 text-left transition-colors"
            >
              <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Patient 069</div>
              <div className="text-[9px] font-mono text-slate-500">syn-069/syn-069</div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleTabChange("clinic");
                setUsername("clinic");
                setPassword("clinic");
              }}
              className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 text-left transition-colors"
            >
              <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400">Clinic Hub</div>
              <div className="text-[9px] font-mono text-slate-500">clinic/clinic</div>
            </button>
          </div>
        </div>

        {/* Back link */}
        <div className="text-center pt-1">
          <Link href="/" className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
            ← Return to MediGraph Home
          </Link>
        </div>
      </div>
    </main>
  );
}
