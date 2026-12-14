import { useState } from "react";

type Result = {
  score: number;
  matched_skills: string[];
  missing_skills: string[];
  suggestions: string[];
};

export default function Match() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function analyze(formData: FormData) {
    setResult(null);
    setError("");
    setLoading(true);
    try {
      const res = await fetch("http://localhost:8000/api/analyze", {
        method: "POST",
        body: formData,
      });
      if (res.ok) setResult(await res.json());
      else setError("The analysis failed. Please try again.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <h2>Check your match</h2>
      <form action={analyze}>
        <input type="file" name="file" accept=".pdf" required />
        <textarea
          name="job_description"
          placeholder="Paste job description"
          rows={4}
          cols={50}
          required
        />
        <button type="submit" disabled={loading}>
          {loading ? "Analyzing..." : "Analyze with AI"}
        </button>
      </form>
      {error && <p>{error}</p>}
      {result && (
        <div>
          <p>Score: {result.score}/100</p>
          <p>Matched: {result.matched_skills.join(", ") || "none"}</p>
          <p>Missing: {result.missing_skills.join(", ") || "none"}</p>
          <h3>Suggestions</h3>
          <ul>
            {result.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}