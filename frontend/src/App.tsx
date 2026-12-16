import { useEffect, useState } from "react";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000/api";
const API = `${BASE}/applications`;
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

type Analysis = { suggestions?: string[] };

function parseAnalysis(text: string): Analysis {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function readToken(): string | null {
  try {
    return localStorage.getItem("token");
  } catch {
    return null;
  }
}

function AuthForm({ onToken }: { onToken: (token: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");

  async function submit(formData: FormData) {
    setError("");
    try {
      const res = await fetch(`${BASE}/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          password: formData.get("password"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          typeof data.detail === "string" ? data.detail : "Please check your details."
        );
        return;
      }
      onToken(data.token);
    } catch {
      setError("Could not reach the server.");
    }
  }

  return (
    <main>
      <h1>Job Tracker</h1>
      <h2>{mode === "login" ? "Log in" : "Create an account"}</h2>
      <form action={submit} className="auth">
        <input name="email" type="email" placeholder="Email" required />
        <input
          name="password"
          type="password"
          placeholder="Password (8+ characters)"
          minLength={8}
          required
        />
        <button type="submit">{mode === "login" ? "Log in" : "Sign up"}</button>
      </form>
      {error && <p>{error}</p>}
      <p>
        {mode === "login" ? "New here? " : "Already have an account? "}
        <button onClick={() => setMode(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "Create an account" : "Log in"}
        </button>
      </p>
    </main>
  );
}

export default function App() {
  const [token, setToken] = useState<string | null>(readToken);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [resume, setResume] = useState<File | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");

  function saveToken(newToken: string) {
    try {
      localStorage.setItem("token", newToken);
    } catch {
      // storage unavailable: the login lasts until the page closes
    }
    setToken(newToken);
  }

  function logout() {
    try {
      localStorage.removeItem("token");
    } catch {
      // nothing to remove
    }
    setToken(null);
    setJobs([]);
  }

  async function api(
    url: string,
    options: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {}
  ) {
    const res = await fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      logout();
      return null;
    }
    return res;
  }

  useEffect(() => {
    if (!token) return;
    fetch(API, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (res.status === 401) {
          logout();
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((data) => data && setJobs(data));
  }, [token]);

  if (!token) return <AuthForm onToken={saveToken} />;

  async function addJob(formData: FormData) {
    const res = await api(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: formData.get("company"),
        role: formData.get("role"),
        job_description: formData.get("job_description"),
      }),
    });
    if (!res || !res.ok) return;
    const newJob = await res.json();
    setJobs((current) => [...current, newJob]);
  }

  async function changeStatus(id: number, status: string) {
    const res = await api(`${API}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res || !res.ok) return;
    setJobs((current) =>
      current.map((j) => (j.id === id ? { ...j, status } : j))
    );
  }

  async function deleteJob(id: number) {
    const res = await api(`${API}/${id}`, { method: "DELETE" });
    if (!res || !res.ok) return;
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
      const res = await api(`${API}/${id}/analyze`, { method: "POST", body });
      if (!res) return;
            if (!res.ok) {
        setError(
          res.status === 429
            ? "Daily analysis limit reached. Try again tomorrow."
            : "The analysis failed. Please try again."
        );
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
      <div className="topbar">
        <h1>Job Tracker</h1>
        <button onClick={logout}>Log out</button>
      </div>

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