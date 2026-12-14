import { useEffect, useState } from "react";

const API = "http://localhost:8000/api/applications";
const STATUSES = ["Saved", "Applied", "Interview", "Offer", "Rejected"];

type Job = {
  id: number;
  company: string;
  role: string;
  status: string;
  job_description: string;
  match_score: number | null;
  analysis: string;
};

type Analysis = { missing_skills?: string[]; suggestions?: string[] };

function parseAnalysis(text: string): Analysis {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [resume, setResume] = useState<File | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(API).then((res) => res.json()).then(setJobs);
  }, []);

  async function addJob(formData: FormData) {
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: formData.get("company"),
        role: formData.get("role"),
        job_description: formData.get("job_description"),
      }),
    });
    if (!res.ok) return;
    const newJob = await res.json();
    setJobs((current) => [...current, newJob]);
  }

  async function changeStatus(id: number, status: string) {
    const res = await fetch(`${API}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return;
    setJobs((current) =>
      current.map((j) => (j.id === id ? { ...j, status } : j))
    );
  }

  async function deleteJob(id: number) {
    const res = await fetch(`${API}/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    setJobs((current) => current.filter((j) => j.id !== id));
  }

  async function analyzeJob(id: number) {
    if (!resume) {
      setError("Choose your resume PDF first.");
      return;
    }
    setError("");
    setBusyId(id);
    try {
      const body = new FormData();
      body.append("file", resume);
      const res = await fetch(`${API}/${id}/analyze`, { method: "POST", body });
      if (!res.ok) {
        setError("The analysis failed. Please try again.");
        return;
      }
      const updated = await res.json();
      setJobs((current) => current.map((j) => (j.id === id ? updated : j)));
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main>
      <h1>Job Tracker</h1>

      <form action={addJob}>
        <input name="company" placeholder="Company" required />
        <input name="role" placeholder="Role" required />
        <textarea name="job_description" placeholder="Job description" rows={2} />
        <button type="submit">Add job</button>
      </form>

      <p>
        Your resume (PDF):{" "}
        <input
          type="file"
          accept=".pdf"
          onChange={(e) => setResume(e.target.files?.[0] ?? null)}
        />
      </p>
      {error && <p>{error}</p>}

      <div className="board">
        {STATUSES.map((status) => (
          <section key={status}>
            <h2>{status}</h2>
            {jobs
              .filter((job) => job.status === status)
              .map((job) => {
                const analysis = parseAnalysis(job.analysis);
                return (
                  <article key={job.id}>
                    <strong>{job.company}</strong>
                    <p>{job.role}</p>
                    {job.match_score !== null && <p>Match: {job.match_score}/100</p>}
                    {analysis.suggestions && (
                      <details>
                        <summary>Tips</summary>
                        <ul>
                          {analysis.suggestions.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <select
                      aria-label="Status"
                      value={job.status}
                      onChange={(e) => changeStatus(job.id, e.target.value)}
                    >
                      {STATUSES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => analyzeJob(job.id)}
                      disabled={busyId === job.id || !job.job_description.trim()}
                    >
                      {busyId === job.id ? "Analyzing..." : "Analyze"}
                    </button>
                    <button onClick={() => deleteJob(job.id)}>Delete</button>
                  </article>
                );
              })}
          </section>
        ))}
      </div>
    </main>
  );
}