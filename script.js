let schedule = [];

// ── Gemini API ──────────────────────────────────────────────

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    schedule: {
      type: "array",
      items: {
        type: "object",
        properties: {
          day:             { type: "integer" },
          topics:          { type: "array", items: { type: "string" } },
          estimated_hours: { type: "number" },
          priority:        { type: "string", enum: ["high", "medium", "low"] }
        },
        required: ["day", "topics", "estimated_hours", "priority"]
      }
    }
  },
  required: ["schedule"]
};

async function callGemini(prompt, apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA
      }
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini API error ${res.status}: ${err.slice(0, 200)}`);
  }

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("No content returned by the model.");
  return JSON.parse(text);
}

// ── Prompts ─────────────────────────────────────────────────

function buildPrompt(syllabus, totalDays, hoursPerDay) {
  return `You are a study planning assistant. Break the following syllabus into a day-by-day study plan.

Syllabus:
"""
${syllabus}
"""

Constraints:
- Total study days: ${totalDays}
- Hours per day: ${hoursPerDay}
- Cover every topic exactly once, in a sensible learning order.
- Keep daily estimated_hours close to ${hoursPerDay}.
- Assign priority (high / medium / low) based on how exam-critical the day's topics are.
- Return exactly ${totalDays} days numbered 1 to ${totalDays}.
- Respond with JSON only, matching the provided schema.`;
}

// ── Render ───────────────────────────────────────────────────

function render() {
  const grid = document.getElementById("scheduleGrid");

  if (!schedule.length) {
    grid.innerHTML = '<p class="empty">No schedule yet — fill in the form and click Generate.</p>';
    return;
  }

  grid.innerHTML = "";

  schedule.sort((a, b) => a.day - b.day).forEach(dayObj => {
    const doneCount = dayObj.topics.filter(t => t.done).length;

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-header">
        <h3>Day ${dayObj.day}</h3>
        <span class="hours">${dayObj.estimated_hours}h</span>
      </div>
      <span class="priority ${dayObj.priority}">${dayObj.priority} priority</span>
      <ul class="topics">
        ${dayObj.topics.map((t, i) => `
          <li class="${t.done ? "done" : ""}">
            <input type="checkbox" data-day="${dayObj.day}" data-i="${i}" ${t.done ? "checked" : ""}>
            <span>${t.text}</span>
          </li>
        `).join("")}
      </ul>
      <div class="card-footer">
        <span class="progress">${doneCount} / ${dayObj.topics.length} done</span>
      </div>
    `;

    grid.appendChild(card);
  });

  // Checkbox toggle
  grid.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener("change", e => {
      const day = Number(e.target.dataset.day);
      const i   = Number(e.target.dataset.i);
      schedule.find(d => d.day === day).topics[i].done = e.target.checked;
      render();
    });
  });

}

// ── Generate full schedule ───────────────────────────────────

document.getElementById("generateBtn").addEventListener("click", async () => {
  const apiKey     = document.getElementById("apiKey").value.trim();
  const syllabus   = document.getElementById("syllabus").value.trim();
  const totalDays  = Number(document.getElementById("totalDays").value);
  const hoursPerDay = Number(document.getElementById("hoursPerDay").value);

  if (!apiKey)    return setStatus("Enter your Gemini API key.", true);
  if (!syllabus)  return setStatus("Paste a syllabus first.", true);

  const btn = document.getElementById("generateBtn");
  btn.disabled = true;
  setStatus("Generating schedule…");

  try {
    const result = await callGemini(buildPrompt(syllabus, totalDays, hoursPerDay), apiKey);
    schedule = result.schedule.map(d => ({
      day:             d.day,
      estimated_hours: d.estimated_hours,
      priority:        d.priority.toLowerCase(),
      topics:          d.topics.map(t => ({ text: t, done: false }))
    }));
    render();
    setStatus(`Done — ${schedule.length}-day plan created.`);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// ── Helpers ──────────────────────────────────────────────────

function setStatus(msg, isErr = false) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.className = isErr ? "err" : "";
}
