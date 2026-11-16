"use client";
import React, { useEffect, useState } from "react";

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
      alert("Please add at least one medication to the prescription.");
      return;
    }

    setSavingRx(true);
    setSaveSuccessMsg(null);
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

      const resJson = await res.json();
      setSaveSuccessMsg(
        `✓ Prescription signed & issued! ${pendingMeds.length} medicines live synced to Patient Portal.`
      );
      setPendingMeds([]);

      // Reload updated prescription and switch to preview
      await loadPrescriptionData();
      if (onPrescriptionSaved) onPrescriptionSaved();

      setTimeout(() => {
        setActiveTab("preview");
      }, 1200);
    } catch (e: any) {
      alert(`Error saving prescription: ${e?.message || String(e)}`);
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
      alert("Failed to download PDF. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 print:p-0 print:bg-white print:static">
      {/* Print style */}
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

      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-4 flex flex-col max-h-[92vh] print:max-h-none print:border-none print:shadow-none print:rounded-none">
        
        {/* Top Control Bar */}
        <div className="no-print bg-slate-50 dark:bg-slate-800/80 px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center text-lg font-bold shadow-md shadow-blue-500/20">
              ℞
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Clinical Prescription Studio
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {data?.synthetic_id || patientId.slice(0, 8)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Prescribe medicines that instantly sync to Patient Portal & QR PDF
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Tab Switcher: Prescribe vs Preview */}
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs font-semibold shadow-2xs">
              <button
                type="button"
                onClick={() => setActiveTab("prescribe")}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                  activeTab === "prescribe"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <span>✍️</span>
                <span>Prescribe Medicines</span>
                {pendingMeds.length > 0 && (
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-900 text-[10px] font-bold flex items-center justify-center">
                    {pendingMeds.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                  activeTab === "preview"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <span>📄</span>
                <span>Preview & Official Rx ({data?.medications?.length || 0})</span>
              </button>
            </div>

            {/* Language toggle for Preview */}
            {activeTab === "preview" && (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    lang === "en" ? "bg-blue-600 text-white font-semibold" : "text-slate-500"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("hi")}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    lang === "hi" ? "bg-blue-600 text-white font-semibold" : "text-slate-500"
                  }`}
                >
                  हिन्दी
                </button>
              </div>
            )}

            {/* Download PDF button */}
            {activeTab === "preview" && (
              <button
                onClick={handleDownloadPdf}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-2xs disabled:opacity-50"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>{downloading ? "PDF..." : "Download PDF"}</span>
              </button>
            )}

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Success Alert Banner */}
        {saveSuccessMsg && (
          <div className="no-print bg-emerald-50 dark:bg-emerald-950/70 border-b border-emerald-200 dark:border-emerald-800 px-6 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
            <span>{saveSuccessMsg}</span>
            <button
              type="button"
              onClick={() => setSaveSuccessMsg(null)}
              className="text-emerald-600 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: PRESCRIBE STUDIO */}
        {activeTab === "prescribe" && (
          <div className="overflow-y-auto p-6 sm:p-8 flex-1 bg-slate-50/60 dark:bg-slate-950/40 space-y-6">
            
            {/* Quick 1-Click Medication Presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  ⚡ Quick Presets (Click to autofill):
                </span>
                <span className="text-[11px] text-slate-400">Top Indian Formulations</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_DRUG_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelectPreset(p)}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-all hover:border-blue-400 hover:shadow-2xs text-left"
                  >
                    <span className="text-blue-600 dark:text-blue-400 mr-1">+</span>
                    <span>{p.name}</span>
                    <span className="text-[10px] text-slate-400 ml-1">({p.frequency})</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Prescribing Form Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <span>💊</span> Prescription Details
              </h4>

              <form onSubmit={handleAddMedication} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Medication / Brand Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="e.g. Pantoprazole 40mg or Pan-D"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Generic (INN) Name
                    </label>
                    <input
                      type="text"
                      value={genericInput}
                      onChange={(e) => setGenericInput(e.target.value)}
                      placeholder="e.g. Pantoprazole Sodium"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Dose Strength
                    </label>
                    <input
                      type="text"
                      value={doseInput}
                      onChange={(e) => setDoseInput(e.target.value)}
                      placeholder="e.g. 500mg, 40mg"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Frequency
                    </label>
                    <select
                      value={freqInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFreqInput(val);
                        if (val === "OD") {
                          setTimingInput("Before Breakfast");
                          setInstrEnInput("Take 1 tablet 30 minutes before breakfast with water");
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
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="OD">OD (Once Daily / सुबह)</option>
                      <option value="BD">BD (Twice Daily / सुबह व शाम)</option>
                      <option value="TDS">TDS (Thrice Daily / सुबह, दोपहर, रात)</option>
                      <option value="HS">HS (At Bedtime / रात को)</option>
                      <option value="SOS">SOS (As Needed / आवश्यकतानुसार)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Meal Timing
                    </label>
                    <select
                      value={timingInput}
                      onChange={(e) => setTimingInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="Before Breakfast">🌅 Before Breakfast (खाली पेट)</option>
                      <option value="After Meals">🍽️ After Meals (भोजन के बाद)</option>
                      <option value="With Food">🥪 With Food (भोजन के साथ)</option>
                      <option value="At Bedtime">🌙 At Bedtime (सोते समय)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Duration
                    </label>
                    <select
                      value={durationInput}
                      onChange={(e) => setDurationInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="3 days">3 Days (3 दिन)</option>
                      <option value="5 days">5 Days (5 दिन)</option>
                      <option value="7 days">7 Days (1 हफ्ता)</option>
                      <option value="14 days">14 Days (2 हफ्ते)</option>
                      <option value="30 days">30 Days (1 महीना)</option>
                    </select>
                  </div>
                </div>

                {/* Bilingual Instructions preview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      English Instruction for Patient
                    </label>
                    <input
                      type="text"
                      value={instrEnInput}
                      onChange={(e) => setInstrEnInput(e.target.value)}
                      placeholder="e.g. Take 1 tablet after meals with water"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Hindi Instruction (हिन्दी निर्देश)
                    </label>
                    <input
                      type="text"
                      value={instrHiInput}
                      onChange={(e) => setInstrHiInput(e.target.value)}
                      placeholder="e.g. भोजन के बाद 1 गोली पानी के साथ लें"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>+</span>
                    <span>Add to Prescription Cart</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Prescriptions Cart / List to be Signed */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                    <span>📋</span> Prescription Cart ({pendingMeds.length} Items)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Review and digitally sign to issue official prescription
                  </p>
                </div>

                {pendingMeds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPendingMeds([])}
                    className="text-xs text-rose-500 hover:underline font-semibold"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {pendingMeds.length === 0 ? (
                <div className="p-8 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-center text-slate-400 text-xs">
                  No medicines added yet. Choose a preset above or enter details to add medications.
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingMeds.map((med, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between gap-3 flex-wrap"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <strong className="text-sm font-bold text-slate-900 dark:text-white">
                            {med.name}
                          </strong>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900">
                            {med.dose} • {med.frequency}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                            {med.timing}
                          </span>
                          <span className="text-xs text-slate-400 font-mono">
                            ⏳ {med.duration}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {med.generic && <span className="font-medium mr-2">INN: {med.generic}</span>}
                          <span>EN: {med.instructions_en}</span>
                          <span className="mx-1">•</span>
                          <span className="text-slate-600 dark:text-slate-400">हिन्दी: {med.instructions_hi}</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemovePendingMed(idx)}
                        className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 text-xs font-semibold transition-colors"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Doctor Sign-off & Submit */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
                <div className="text-xs text-slate-500 space-y-0.5">
                  <div>
                    Prescribing Doctor: <strong className="text-slate-900 dark:text-white">{doctorName}</strong> ({doctorReg})
                  </div>
                  <div>Department: {department}</div>
                </div>

                <button
                  type="button"
                  onClick={handleSignAndIssue}
                  disabled={savingRx || pendingMeds.length === 0}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-sm shadow-md shadow-emerald-500/20 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-2"
                >
                  {savingRx ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Signing & Issuing Rx...</span>
                    </>
                  ) : (
                    <>
                      <span>✍️</span>
                      <span>Sign & Issue Prescription ({pendingMeds.length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: OFFICIAL RX SLIP PREVIEW & PDF */}
        {activeTab === "preview" && (
          <div className="overflow-y-auto p-6 sm:p-10 flex-1 bg-slate-100/50 dark:bg-slate-950/50 print:p-0 print:bg-white">
            {loading && (
              <div className="py-24 text-center text-slate-500 text-sm flex items-center justify-center gap-3">
                <span className="w-5 h-5 rounded-full border-2 border-slate-300 border-t-blue-500 animate-spin" />
                {lang === "en" ? "Compiling official prescription slip..." : "चिकित्सकीय पर्चा तैयार किया जा रहा है..."}
              </div>
            )}

            {err && (
              <div className="p-6 bg-red-50 dark:bg-red-950/40 rounded-2xl border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-center text-sm">
                {err}
              </div>
            )}

            {!loading && data && (
              <div
                id="printable-prescription"
                className="max-w-3xl mx-auto bg-white text-slate-900 rounded-2xl shadow-sm border border-slate-200 p-8 sm:p-10 space-y-6 text-sm"
                style={{ fontFamily: "'Inter', sans-serif" }}
              >
                {/* Header: Clinic Details */}
                <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-blue-600">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-base">
                        +
                      </span>
                      <h1 className="text-xl font-bold tracking-tight text-slate-900">
                        {data.clinic_name}
                      </h1>
                    </div>
                    <p className="text-xs text-blue-600 font-medium">
                      {data.clinic_sub}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {data.clinic_address}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Phone: {data.clinic_phone}
                    </p>
                  </div>

                  <div className="text-right space-y-1 shrink-0">
                    <span className="inline-block px-3 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-700 font-bold text-xs uppercase tracking-wider">
                      ℞ Prescription
                    </span>
                    <div className="text-xs font-mono text-slate-600">
                      <strong>Rx No:</strong> {data.rx_number}
                    </div>
                    <div className="text-xs text-slate-500">
                      <strong>Date:</strong> {data.encounter_date}
                    </div>
                  </div>
                </div>

                {/* Patient Demographics & Vitals */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Patient ID</span>
                    <strong className="text-slate-800 font-mono">{data.synthetic_id}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Gender / DOB</span>
                    <strong className="text-slate-800 capitalize">{data.gender} • {data.dob}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Blood Pressure</span>
                    <strong className="text-slate-800">{data.vitals?.BP || "120/80 mmHg"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Pulse Rate</span>
                    <strong className="text-slate-800">{data.vitals?.Pulse || "76 bpm"}</strong>
                  </div>
                </div>

                {/* Allergies Alert */}
                {data.allergies && data.allergies.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                    <span className="font-bold">⚠️ Known Allergies:</span>
                    <span>{data.allergies.join(", ")}</span>
                  </div>
                )}

                {/* Chief Complaint & Diagnosis */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-3 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1">
                    <span className="font-bold text-slate-700 block uppercase tracking-wider text-[10px]">
                      {lang === "en" ? "Chief Complaints" : "प्रमुख स्वास्थ्य शिकायतें"}
                    </span>
                    <p className="text-slate-600">
                      {data.chief_complaints?.length ? data.chief_complaints.join(", ") : "Routine Consultation"}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1">
                    <span className="font-bold text-slate-700 block uppercase tracking-wider text-[10px]">
                      {lang === "en" ? "Provisional Diagnosis" : "संभावित निदान (Diagnosis)"}
                    </span>
                    <p className="text-slate-600">
                      {data.diagnoses?.length ? data.diagnoses.join(", ") : "Clinical Evaluation Completed"}
                    </p>
                  </div>
                </div>

                {/* Rx Medications Table */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <span className="text-base text-blue-600 font-bold">℞</span>
                      <span>{lang === "en" ? "Prescribed Medications (दवाइयाँ)" : "निर्धारित दवाइयां (Medications)"}</span>
                    </h2>
                    <span className="text-[11px] text-slate-500">
                      {data.medications?.length || 0} active drugs
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="p-3">#</th>
                          <th className="p-3">{lang === "en" ? "Drug & Generic Name" : "दवा एवं जेनेरिक नाम"}</th>
                          <th className="p-3">{lang === "en" ? "Dose & Frequency" : "मात्रा व आवृत्ति"}</th>
                          <th className="p-3">{lang === "en" ? "Meal Timing & Instructions" : "समय व निर्देश"}</th>
                          <th className="p-3 text-right">{lang === "en" ? "Duration" : "अवधि"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(data.medications || []).map((m, i) => (
                          <tr key={i} className="hover:bg-slate-50/80 transition-colors">
                            <td className="p-3 font-mono text-slate-400">{i + 1}</td>
                            <td className="p-3">
                              <strong className="text-slate-900 block font-semibold">{m.name}</strong>
                              {m.generic && <span className="text-[10px] text-slate-500 block font-mono">{m.generic}</span>}
                            </td>
                            <td className="p-3 font-mono font-medium text-blue-700">
                              {m.dose} • {m.frequency}
                            </td>
                            <td className="p-3 text-slate-700">
                              <span className="font-semibold block">{m.timing}</span>
                              <span className="text-[11px] text-slate-500">
                                {lang === "en" ? m.instructions_en : m.instructions_hi}
                              </span>
                            </td>
                            <td className="p-3 text-right font-medium text-slate-600">
                              {m.duration}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Doctor Signature Block */}
                <div className="pt-8 border-t border-slate-200 flex items-end justify-between text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">DPDP Act Compliance</span>
                    <p className="text-[11px] text-slate-500">
                      Digitally generated & securely stored 100% on-premises.
                    </p>
                  </div>

                  <div className="text-right space-y-1">
                    <div className="font-mono text-blue-600 font-bold text-sm">
                      {data.doctor_name || doctorName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Reg No: {data.doctor_reg || doctorReg}
                    </div>
                    <div className="text-[11px] text-slate-500">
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
