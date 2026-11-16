import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import path from "path";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const patientId = body.patient_id || body.patientId;

    if (!patientId) {
      return NextResponse.json({ detail: "Missing patient_id" }, { status: 400 });
    }

    // Locate python and CLI script
    const venvPython = path.resolve(process.cwd(), "..", "api", ".venv", "Scripts", "python.exe");
    const scriptPath = path.resolve(process.cwd(), "..", "api", "prescribe_cli.py");

    const result = await new Promise<string>((resolve, reject) => {
      const proc = spawn(venvPython, [scriptPath, patientId], {
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      });
      let stdout = "";
      let stderr = "";

      proc.stdout.on("data", (d) => {
        stdout += d.toString();
      });

      proc.stderr.on("data", (d) => {
        stderr += d.toString();
      });

      proc.on("close", (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          reject(new Error(stderr || stdout || `Process exited with code ${code}`));
        }
      });

      proc.stdin.write(JSON.stringify(body));
      proc.stdin.end();
    });

    const parsed = JSON.parse(result.trim());
    return NextResponse.json(parsed);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to prescribe" }, { status: 500 });
  }
}

