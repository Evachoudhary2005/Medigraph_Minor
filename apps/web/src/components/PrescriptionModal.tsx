"use client";
import React, { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { Badge, Button, cx } from "@/components/ui";

export type PrescriptionData = {
  clinic_name: string;
  clinic_sub: string;
  clinic_address: string;
  clinic_phone: string;
  patient_id: string;
  synthetic_id: string;
  preferred_language: string;
  gender: string;
  dob: string;
  rx_number: string;
  encounter_date: string;
  doctor_name: string;
  doctor_reg: string;
  department: string;
  vitals: Record<string, string>;
  allergies: string[];
  chief_complaints: string[];
  diagnoses: string[];
  medications: Array<{
    name: string;
    generic?: string;
    dose: string;
    route: string;
    frequency: string;
    timing: string;
    instructions_en: string;
    instructions_hi: string;
    duration: string;
  }>;
  care_plan: string[];
  follow_up_date: string;
};

export type NewMedication = {
  name: string;
  generic: string;
  dose: string;
  route: string;
  frequency: string;
  timing: string;
  instructions_en: string;
  instructions_hi: string;
  duration: string;
  drug_class?: string;
};

interface PrescriptionModalProps {
  patientId: string;
  isOpen: boolean;
  onClose: () => void;
  defaultLang?: "en" | "hi";
  onPrescriptionSaved?: () => void;
}

const COMMON_DRUG_PRESETS: Array<{
  name: string;
  generic: string;
  dose: string;
  frequency: string;
  timing: string;
  duration: string;
  drug_class: string;
  instructions_en: string;
  instructions_hi: string;
}> = [
  {
    name: "Pantoprazole 40mg",
    generic: "Pantoprazole Sodium IP",
    dose: "40mg",
    frequency: "OD",
    timing: "Before Breakfast",
    duration: "7 days",
    drug_class: "PPI / Antacid",
    instructions_en: "Take 1 tablet 30 minutes before breakfast with water",
    instructions_hi: "सुबह नाश्ते से 30 मिनट पहले 1 गोली पानी के साथ लें",
  },
  {
    name: "Paracetamol 650mg",
    generic: "Paracetamol IP",
    dose: "650mg",
    frequency: "TDS",
    timing: "After Meals",
    duration: "3 days",
    drug_class: "Analgesic / Antipyretic",
    instructions_en: "Take 1 tablet after meals for fever/pain",
    instructions_hi: "भोजन के बाद बुखार या दर्द होने पर 1 गोली लें",
  },
  {
    name: "Amoxicillin 500mg",
    generic: "Amoxicillin Trihydrate IP",
    dose: "500mg",
    frequency: "BD",
    timing: "After Meals",
    duration: "5 days",
    drug_class: "Antibiotic",
    instructions_en: "Take 1 capsule twice daily after food",
    instructions_hi: "भोजन के बाद दिन में 2 बार 1 कैप्सूल लें",
  },
  {
    name: "Metformin 500mg",
    generic: "Metformin Hydrochloride IP",
    dose: "500mg",
    frequency: "BD",
    timing: "With Food",
    duration: "30 days",
    drug_class: "Oral Antidiabetic",
    instructions_en: "Take 1 tablet with breakfast and dinner",
    instructions_hi: "सुबह व रात के भोजन के साथ 1 गोली लें",
  },
  {
    name: "Cetirizine 10mg",
    generic: "Cetirizine Hydrochloride IP",
    dose: "10mg",
    frequency: "HS",
    timing: "At Bedtime",
    duration: "5 days",
    drug_class: "Antihistamine / Allergy",
    instructions_en: "Take 1 tablet at night before sleeping",
    instructions_hi: "रात को सोने से पहले 1 गोली लें",
  },
  {
    name: "Telmisartan 40mg",
    generic: "Telmisartan IP",
    dose: "40mg",
    frequency: "OD",
    timing: "Morning",
    duration: "30 days",
    drug_class: "Antihypertensive",
    instructions_en: "Take 1 tablet once daily in the morning",
    instructions_hi: "रोजाना सुबह 1 गोली पानी के साथ लें",
  },
  {
    name: "Azithromycin 500mg",
    generic: "Azithromycin Dihydrate IP",
    dose: "500mg",
    frequency: "OD",
    timing: "After Meals",
    duration: "3 days",
    drug_class: "Macrolide Antibiotic",
    instructions_en: "Take 1 tablet once daily after lunch/dinner",
    instructions_hi: "दिन में एक बार भोजन के बाद 1 गोली लें",
  },
];

export default function PrescriptionModal({
  patientId,
  isOpen,
  onClose,
  defaultLang = "en",
  onPrescriptionSaved,
}: PrescriptionModalProps) {
  const [data, setData] = useState<PrescriptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [lang, setLang] = useState<"en" | "hi">(defaultLang);
  const [downloading, setDownloading] = useState(false);
  const [activeTab, setActiveTab] = useState<"prescribe" | "preview">("prescribe");

  // New Prescription Form State
  const [nameInput, setNameInput] = useState("");
  const [genericInput, setGenericInput] = useState("");
  const [doseInput, setDoseInput] = useState("500mg");
  const [freqInput, setFreqInput] = useState("OD");
  const [timingInput, setTimingInput] = useState("After Meals");
  const [durationInput, setDurationInput] = useState("5 days");
  const [instrEnInput, setInstrEnInput] = useState("Take with water after meals");
  const [instrHiInput, setInstrHiInput] = useState("भोजन के बाद पानी के साथ लें");
  const [drugClassInput, setDrugClassInput] = useState("");

  const [pendingMeds, setPendingMeds] = useState<NewMedication[]>([]);
  const [savingRx, setSavingRx] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const [doctorName, setDoctorName] = useState("Doctor");
  const [doctorReg, setDoctorReg] = useState("NMC-2026-MED");
  const [department, setDepartment] = useState("General Medicine");

  async function loadPrescriptionData() {
    if (!patientId) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/v1/patients/${encodeURIComponent(patientId)}/prescription`);
      if (!res.ok) throw new Error("Could not retrieve prescription data");
      const json = await res.json();
      setData(json);
      if (json.doctor_name) setDoctorName(json.doctor_name);
      if (json.doctor_reg) setDoctorReg(json.doctor_reg);
      if (json.department) setDepartment(json.department);
      if (json.preferred_language === "hi") setLang("hi");
    } catch (e: any) {
      setErr(e?.message || "Failed to load prescription");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isOpen && patientId) {
      loadPrescriptionData();
    }
  }, [isOpen, patientId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function handleSelectPreset(preset: (typeof COMMON_DRUG_PRESETS)[0]) {
    setNameInput(preset.name);
    setGenericInput(preset.generic);
    setDoseInput(preset.dose);
    setFreqInput(preset.frequency);
    setTimingInput(preset.timing);
    setDurationInput(preset.duration);
    setInstrEnInput(preset.instructions_en);
    setInstrHiInput(preset.instructions_hi);
    setDrugClassInput(preset.drug_class);
  }

  function handleAddMedication(e: React.FormEvent) {
    e.preventDefault();
    if (!nameInput.trim()) return;

    const newMed: NewMedication = {
      name: nameInput.trim(),
      generic: genericInput.trim() || nameInput.trim(),
      dose: doseInput.trim() || "1 tab",
      route: "Oral",
      frequency: freqInput.trim() || "OD",
      timing: timingInput.trim() || "After Meals",
      instructions_en: instrEnInput.trim() || "Take with water",
      instructions_hi: instrHiInput.trim() || "पानी के साथ लें",
      duration: durationInput.trim() || "5 days",
      drug_class: drugClassInput.trim() || "Prescribed Medication",
    };

    setPendingMeds((prev) => [...prev, newMed]);
    setActionErr(null);

    // Reset form to defaults
    setNameInput("");
    setGenericInput("");
    setDoseInput("500mg");
    setFreqInput("OD");
    setTimingInput("After Meals");
    setDurationInput("5 days");
    setInstrEnInput("Take with water after meals");
    setInstrHiInput("भोजन के बाद पानी के साथ लें");
    setDrugClassInput("");
  }

  function handleRemovePendingMed(idx: number) {
    setPendingMeds((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSignAndIssue() {
    if (pendingMeds.length === 0) {
      setActionErr("Add at least one medication before signing.");
      return;
    }

    setSavingRx(true);
    setSaveSuccessMsg(null);
    setActionErr(null);
    try {
      const res = await fetch("/portal-api/prescribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_id: patientId,
          doctor_name: doctorName,
          doctor_reg: doctorReg,
          department,
          medications: pendingMeds,
        }),
      });

      if (!res.ok) {
        throw new Error(await res.text());
      }

      await res.json();
      const count = pendingMeds.length;
      setSaveSuccessMsg(
        `Prescription signed and issued — ${count} medicine${
          count === 1 ? "" : "s"
        } synced to the Patient Portal.`
      );
      setPendingMeds([]);

      // Reload updated prescription and switch to preview
      await loadPrescriptionData();
      if (onPrescriptionSaved) onPrescriptionSaved();

      setTimeout(() => {
        setActiveTab("preview");
      }, 1200);
    } catch (e: any) {
      setActionErr(`Error saving prescription: ${e?.message || String(e)}`);
    } finally {
      setSavingRx(false);
    }
  }

  async function handleDownloadPdf() {
    try {
      setDownloading(true);
      const url = `/api/v1/patients/${encodeURIComponent(patientId)}/prescription/pdf`;
      const a = document.createElement("a");
      a.href = url;
      a.download = `Prescription-${data?.synthetic_id || patientId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      setActionErr("Failed to download PDF. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/45 p-3 backdrop-blur-[2px] sm:p-6 print:static print:bg-white print:p-0"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Clinical prescription"
    >
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-prescription,
          #printable-prescription * {
            visibility: visible;
          }
          #printable-prescription {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0 !important;
            padding: 1.5cm !important;
            border: none !important;
            box-shadow: none !important;
            background: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="relative my-4 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-card border border-line bg-surface shadow-dialog print:my-0 print:max-h-none print:rounded-none print:border-none print:shadow-none">
        {/* Top bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/40 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-base font-semibold text-accent">
              Rx
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">Prescription</h3>
                <Badge mono>{data?.synthetic_id || patientId.slice(0, 8)}</Badge>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Prescribe medicines that sync to the Patient Portal and Rx PDF.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveTab("prescribe")}
                className={cx(
                  "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors",
                  activeTab === "prescribe"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Prescribe
                {pendingMeds.length > 0 && (
                  <span
                    className={cx(
                      "flex h-4 min-w-4 items-center justify-center rounded px-1 text-[10px] font-semibold num",
                      activeTab === "prescribe"
                        ? "bg-white/20 text-white"
                        : "bg-warning-soft text-warning"
                    )}
                  >
                    {pendingMeds.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={cx(
                  "rounded-md px-2.5 py-1.5 transition-colors",
                  activeTab === "preview"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Preview ({data?.medications?.length || 0})
              </button>
            </div>

            {activeTab === "preview" && (
              <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={cx(
                    "rounded-md px-2 py-1 transition-colors",
                    lang === "en"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("hi")}
                  className={cx(
                    "rounded-md px-2 py-1 transition-colors",
                    lang === "hi"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  हिन्दी
                </button>
              </div>
            )}

            {activeTab === "preview" && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="printer"
                  onClick={handlePrint}
                >
                  Print
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon="download"
                  loading={downloading}
                  disabled={downloading}
                  onClick={handleDownloadPdf}
                >
                  {downloading ? "PDF..." : "Download PDF"}
                </Button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
              aria-label="Close"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Feedback banners */}
        {saveSuccessMsg && (
          <div className="no-print flex items-center justify-between gap-3 border-b border-success-border bg-success-soft px-5 py-2.5 text-xs font-medium text-success">
            <span className="flex items-center gap-2">
              <Icon name="check-circle" className="w-4 h-4 shrink-0" />
              {saveSuccessMsg}
            </span>
            <button
              type="button"
              onClick={() => setSaveSuccessMsg(null)}
              className="rounded p-0.5 hover:bg-success/10"
              aria-label="Dismiss"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {actionErr && (
          <div className="no-print flex items-center justify-between gap-3 border-b border-danger-border bg-danger-soft px-5 py-2.5 text-xs font-medium text-danger">
            <span className="flex items-center gap-2">
              <Icon name="alert-triangle" className="w-4 h-4 shrink-0" />
              {actionErr}
            </span>
            <button
              type="button"
              onClick={() => setActionErr(null)}
              className="rounded p-0.5 hover:bg-danger/10"
              aria-label="Dismiss"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: PRESCRIBE */}
        {activeTab === "prescribe" && (
          <div className="flex-1 space-y-5 overflow-y-auto bg-surface-muted/25 p-5 sm:p-6">
            {/* Presets */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  Quick presets
                </span>
                <span className="text-[11px] text-ink-subtle">Click to autofill</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_DRUG_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelectPreset(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent-border hover:bg-accent-soft/60"
                  >
                    <Icon name="plus" className="w-3 h-3 text-accent" />
                    {p.name}
                    <span className="text-[10px] font-normal text-ink-subtle">
                      {p.frequency}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Prescribing form */}
            <div className="card p-5">
              <h4 className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon name="pill" className="w-4 h-4 text-ink-muted" />
                Medication details
              </h4>

              <form onSubmit={handleAddMedication} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor="rx-name">
                      Medication / brand name
                    </label>
                    <input
                      id="rx-name"
                      type="text"
                      required
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="e.g. Pantoprazole 40mg or Pan-D"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="rx-generic">
                      Generic (INN) name
                    </label>
                    <input
                      id="rx-generic"
                      type="text"
                      value={genericInput}
                      onChange={(e) => setGenericInput(e.target.value)}
                      placeholder="e.g. Pantoprazole Sodium"
                      className="input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="label" htmlFor="rx-dose">
                      Dose strength
                    </label>
                    <input
                      id="rx-dose"
                      type="text"
                      value={doseInput}
                      onChange={(e) => setDoseInput(e.target.value)}
                      placeholder="e.g. 500mg"
                      className="input font-mono"
                    />
                  </div>

                  <div>
                    <label className="label" htmlFor="rx-freq">
                      Frequency
                    </label>
                    <select
                      id="rx-freq"
                      value={freqInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFreqInput(val);
                        if (val === "OD") {
                          setTimingInput("Before Breakfast");
                          setInstrEnInput(
                            "Take 1 tablet 30 minutes before breakfast with water"
                          );
                          setInstrHiInput("सुबह नाश्ते से 30 मिनट पहले 1 गोली लें");
                        } else if (val === "BD") {
                          setTimingInput("After Meals");
                          setInstrEnInput("Take 1 tablet twice daily after meals");
                          setInstrHiInput("भोजन के बाद दिन में 2 बार 1 गोली लें");
                        } else if (val === "TDS") {
                          setTimingInput("After Meals");
                          setInstrEnInput("Take 1 tablet thrice daily after meals");
                          setInstrHiInput("भोजन के बाद दिन में 3 बार 1 गोली लें");
                        } else if (val === "HS") {
                          setTimingInput("At Bedtime");
                          setInstrEnInput("Take 1 tablet at bedtime with water");
                          setInstrHiInput("रात को सोने से पहले 1 गोली लें");
                        }
                      }}
                      className="select"
                    >
                      <option value="OD">OD · Once daily</option>
                      <option value="BD">BD · Twice daily</option>
                      <option value="TDS">TDS · Thrice daily</option>
                      <option value="HS">HS · At bedtime</option>
                      <option value="SOS">SOS · As needed</option>
                    </select>
                  </div>

                  <div>
                    <label className="label" htmlFor="rx-timing">
                      Meal timing
                    </label>
                    <select
                      id="rx-timing"
                      value={timingInput}
                      onChange={(e) => setTimingInput(e.target.value)}
                      className="select"
                    >
                      <option value="Before Breakfast">Before breakfast</option>
                      <option value="After Meals">After meals</option>
                      <option value="With Food">With food</option>
                      <option value="At Bedtime">At bedtime</option>
                    </select>
                  </div>

                  <div>
                    <label className="label" htmlFor="rx-duration">
                      Duration
                    </label>
                    <select
                      id="rx-duration"
                      value={durationInput}
                      onChange={(e) => setDurationInput(e.target.value)}
                      className="select"
                    >
                      <option value="3 days">3 days</option>
                      <option value="5 days">5 days</option>
                      <option value="7 days">7 days</option>
                      <option value="14 days">14 days</option>
                      <option value="30 days">30 days</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="rx-instr-en">
                      English instruction for patient
                    </label>
                    <input
                      id="rx-instr-en"
                      type="text"
                      value={instrEnInput}
                      onChange={(e) => setInstrEnInput(e.target.value)}
                      placeholder="e.g. Take 1 tablet after meals with water"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="rx-instr-hi">
                      Hindi instruction
                    </label>
                    <input
                      id="rx-instr-hi"
                      type="text"
                      value={instrHiInput}
                      onChange={(e) => setInstrHiInput(e.target.value)}
                      placeholder="e.g. भोजन के बाद 1 गोली पानी के साथ लें"
                      className="input"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <Button type="submit" variant="primary" icon="plus">
                    Add to prescription
                  </Button>
                </div>
              </form>
            </div>

            {/* Cart */}
            <div className="card p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <Icon name="list" className="w-4 h-4 text-ink-muted" />
                    Prescription cart
                    <Badge mono>{pendingMeds.length}</Badge>
                  </h4>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Review and digitally sign to issue the official prescription.
                  </p>
                </div>
                {pendingMeds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPendingMeds([])}
                    className="text-xs font-medium text-danger hover:underline"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {pendingMeds.length === 0 ? (
                <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-xs text-ink-muted">
                  No medicines added yet. Choose a preset above or enter details to add medications.
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingMeds.map((med, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-muted/30 p-3.5"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-[13px] font-semibold text-ink">
                            {med.name}
                          </strong>
                          <Badge mono>
                            {med.dose} · {med.frequency}
                          </Badge>
                          <Badge tone="success">{med.timing}</Badge>
                          <span className="text-[11px] text-ink-subtle num">
                            {med.duration}
                          </span>
                        </div>
                        <p className="text-[11px] leading-5 text-ink-muted">
                          {med.generic && (
                            <span className="mr-2 font-medium">INN: {med.generic}</span>
                          )}
                          <span>EN: {med.instructions_en}</span>
                          <span className="mx-1.5 text-line-strong">·</span>
                          <span>हिन्दी: {med.instructions_hi}</span>
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        onClick={() => handleRemovePendingMed(idx)}
                        className="text-danger hover:bg-danger-soft hover:text-danger"
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
                <div className="space-y-0.5 text-xs text-ink-muted">
                  <div>
                    Prescribing doctor:{" "}
                    <span className="font-medium text-ink">{doctorName}</span> ({doctorReg})
                  </div>
                  <div>Department: {department}</div>
                </div>

                <Button
                  variant="primary"
                  icon="check"
                  loading={savingRx}
                  disabled={savingRx || pendingMeds.length === 0}
                  onClick={handleSignAndIssue}
                  className="!border-success !bg-success hover:!bg-[#0B6550]"
                >
                  {savingRx
                    ? "Signing & issuing..."
                    : `Sign & issue prescription (${pendingMeds.length})`}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PREVIEW */}
        {activeTab === "preview" && (
          <div className="flex-1 overflow-y-auto bg-surface-muted/40 p-5 sm:p-8 print:bg-white print:p-0">
            {loading && (
              <div className="flex items-center justify-center gap-3 py-24 text-sm text-ink-muted">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
                {lang === "en"
                  ? "Compiling official prescription slip..."
                  : "चिकित्सकीय पर्चा तैयार किया जा रहा है..."}
              </div>
            )}

            {err && (
              <div className="rounded-lg border border-danger-border bg-danger-soft p-5 text-center text-sm text-danger">
                {err}
              </div>
            )}

            {!loading && data && (
              <div
                id="printable-prescription"
                className="mx-auto max-w-3xl space-y-6 rounded-card border border-line bg-white p-7 text-sm text-ink shadow-card sm:p-9"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-accent pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-sm font-semibold text-white">
                        +
                      </span>
                      <h1 className="text-xl font-semibold tracking-tight text-ink">
                        {data.clinic_name}
                      </h1>
                    </div>
                    <p className="text-xs font-medium text-accent">{data.clinic_sub}</p>
                    <p className="text-[11px] text-ink-muted">{data.clinic_address}</p>
                    <p className="text-[11px] text-ink-muted">Phone: {data.clinic_phone}</p>
                  </div>

                  <div className="shrink-0 space-y-1 text-right">
                    <span className="inline-block rounded-md border border-accent-border bg-accent-soft px-3 py-1 text-xs font-semibold uppercase tracking-wide text-accent">
                      Rx Prescription
                    </span>
                    <div className="font-mono text-xs text-ink-muted">
                      <strong>Rx No:</strong> {data.rx_number}
                    </div>
                    <div className="text-xs text-ink-muted">
                      <strong>Date:</strong> {data.encounter_date}
                    </div>
                  </div>
                </div>

                {/* Patient demographics */}
                <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface-muted/40 p-4 text-xs sm:grid-cols-4">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      Patient ID
                    </span>
                    <strong className="font-mono text-ink">{data.synthetic_id}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      Gender / DOB
                    </span>
                    <strong className="capitalize text-ink">
                      {data.gender} · {data.dob}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      Blood pressure
                    </span>
                    <strong className="text-ink">{data.vitals?.BP || "—"}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      Pulse rate
                    </span>
                    <strong className="text-ink">{data.vitals?.Pulse || "—"}</strong>
                  </div>
                </div>

                {/* Allergies */}
                {data.allergies && data.allergies.length > 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-warning-border bg-warning-soft px-3 py-2.5 text-xs text-warning">
                    <Icon name="alert-triangle" className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <span className="font-semibold">Known allergies:</span>{" "}
                      {data.allergies.join(", ")}
                    </span>
                  </div>
                )}

                {/* Complaint & diagnosis */}
                <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                  <div className="space-y-1 rounded-lg border border-line bg-surface-muted/30 p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                      {lang === "en" ? "Chief complaints" : "प्रमुख स्वास्थ्य शिकायतें"}
                    </span>
                    <p className="text-ink-muted">
                      {data.chief_complaints?.length
                        ? data.chief_complaints.join(", ")
                        : "Routine consultation"}
                    </p>
                  </div>
                  <div className="space-y-1 rounded-lg border border-line bg-surface-muted/30 p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                      {lang === "en" ? "Provisional diagnosis" : "संभावित निदान"}
                    </span>
                    <p className="text-ink-muted">
                      {data.diagnoses?.length
                        ? data.diagnoses.join(", ")
                        : "Clinical evaluation completed"}
                    </p>
                  </div>
                </div>

                {/* Medications table */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h2 className="text-sm font-semibold text-ink">
                      {lang === "en"
                        ? "Prescribed medications"
                        : "निर्धारित दवाइयां"}
                    </h2>
                    <span className="text-[11px] text-ink-subtle num">
                      {data.medications?.length || 0} active drugs
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-line bg-surface-muted/60 font-semibold text-ink-muted">
                        <tr>
                          <th className="p-3">#</th>
                          <th className="p-3">
                            {lang === "en" ? "Drug & generic name" : "दवा एवं जेनेरिक नाम"}
                          </th>
                          <th className="p-3">
                            {lang === "en" ? "Dose & frequency" : "मात्रा व आवृत्ति"}
                          </th>
                          <th className="p-3">
                            {lang === "en" ? "Timing & instructions" : "समय व निर्देश"}
                          </th>
                          <th className="p-3 text-right">
                            {lang === "en" ? "Duration" : "अवधि"}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {(data.medications || []).map((m, i) => (
                          <tr key={i}>
                            <td className="p-3 font-mono text-ink-subtle">{i + 1}</td>
                            <td className="p-3">
                              <strong className="block font-semibold text-ink">
                                {m.name}
                              </strong>
                              {m.generic && (
                                <span className="block font-mono text-[10px] text-ink-subtle">
                                  {m.generic}
                                </span>
                              )}
                            </td>
                            <td className="p-3 font-mono font-medium text-accent">
                              {m.dose} · {m.frequency}
                            </td>
                            <td className="p-3 text-ink-muted">
                              <span className="block font-medium text-ink">{m.timing}</span>
                              <span className="text-[11px]">
                                {lang === "en" ? m.instructions_en : m.instructions_hi}
                              </span>
                            </td>
                            <td className="p-3 text-right font-medium text-ink-muted">
                              {m.duration}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Signature */}
                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-6 text-xs">
                  <div className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      DPDP Act compliance
                    </span>
                    <p className="text-[11px] text-ink-muted">
                      Digitally generated and stored on-premises.
                    </p>
                  </div>

                  <div className="space-y-1 text-right">
                    <div className="font-mono text-sm font-semibold text-accent">
                      {data.doctor_name || doctorName}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Reg No: {data.doctor_reg || doctorReg}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {data.department || department}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
