import { useEffect, useState } from "react";
import Match from "./Match";

const API = "http://localhost:8000/api/applications";
const STATUSES = ["Saved", "Applied", "Interview", "Offer", "Rejected"];

type Job = { id: number; company: string; role: string; status: string };

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);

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

  return (
    <main>
      <h1>Job Tracker</h1>

      <form action={addJob}>
        <input name="company" placeholder="Company" required />
        <input name="role" placeholder="Role" required />
        <button type="submit">Add job</button>
      </form>

      <div className="board">
        {STATUSES.map((status) => (
          <section key={status}>
            <h2>{status}</h2>
            {jobs
              .filter((job) => job.status === status)
              .map((job) => (
                <article key={job.id}>
                  <strong>{job.company}</strong>
                  <p>{job.role}</p>
                  <select
                    aria-label="Status"
                    value={job.status}
                    onChange={(e) => changeStatus(job.id, e.target.value)}
                  >
                    {STATUSES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <button onClick={() => deleteJob(job.id)}>Delete</button>
                </article>
              ))}
          </section>
        ))}
      </div>
            <Match />
    </main>
  );
}