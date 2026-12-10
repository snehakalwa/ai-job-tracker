import { useState } from "react";

type Result = { score: number | null; matched: string[]; missing: string[] };

export default function Match() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  async function checkMatch(formData: FormData) {
    setResult(null);
    setError("");
    const res = await fetch("http://localhost:8000/api/match", {
      method: "POST",
      body: formData,
    });
    if (res.ok) setResult(await res.json());
    else setError("Could not check this resume. Try another PDF.");
  }

  return (
    <div>
      <h2>Check your match</h2>
      <form action={checkMatch}>
        <input type="file" name="file" accept=".pdf" required />
        <textarea name="job_description" placeholder="Paste job description" rows={4} cols={50} required />
        <button type="submit">Check match</button>
      </form>
      {error && <p>{error}</p>}
      {result && (
        <div>
          <p>Score: {result.score ?? "no known skills found in this description"}</p>
          <p>Matched: {result.matched.join(", ") || "none"}</p>
          <p>Missing: {result.missing.join(", ") || "none"}</p>
        </div>
      )}
    </div>
  );
}