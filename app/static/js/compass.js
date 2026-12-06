import { api } from "./api.js";
import { badge, esc, heading, icon, linkTo } from "./ui.js";

const minutesBySession = { 15: [5, 7, 3], 30: [10, 14, 6], 45: [15, 21, 9] };

function planView(data, minutes, useBackup) {
  const [primary, backup] = data.resources;
  const book = useBackup ? backup : primary;
  const focus = data.review_focus.length ? data.review_focus : [data.topic];
  const concepts = new Intl.ListFormat("en", { type: "conjunction" }).format(focus);
  const time = minutesBySession[minutes];
  const tasks = [
    [book ? "Find and read" : "Recall from your notes", book
      ? `Use the index or contents to look up ${concepts}. Pick one worked example and write down why it fits.`
      : `Write what you remember about ${concepts}. Check your notes to fill in one gap.`],
    ["Make an example", `Create your own example of ${focus[0]} and change one detail. Explain what changes and why.`],
    ["Explain from memory", `Without looking, explain ${concepts} in your own words. Mark anything you still need to practise.`],
  ];
  return `<div class="compass-resource">
    <div class="compass-book">
      <span class="icon-frame" aria-hidden="true">${icon(book ? "book" : "path")}</span>
      <div>${badge(useBackup ? "Plan B preview" : "Current plan", useBackup ? "warn" : "neutral")}
        <h2>${esc(book?.title || "Study with your notes")}</h2>
        <p class="muted">${book ? `${esc(book.author)} · ${book.source === "loan"
          ? "Already on your loans" : `${book.available_copies} ${book.available_copies === 1 ? "copy" : "copies"} available`}`
          : useBackup ? "No other linked title is available to you right now." : "No linked title is available to you right now."}</p>
      </div>
    </div>
    ${book ? linkTo(`/books/${book.book_id}`, "View book", "arrow", "button secondary compact") : ""}
  </div>
  ${useBackup ? `<p class="compass-preview">Previewing this session without <strong>${esc(primary.title)}</strong>. The catalog is unchanged.</p>` : ""}
  <ol class="compass-steps" aria-label="Study activities">${tasks.map(([title, prompt], index) => `
    <li><span class="compass-duration">${time[index]} min</span><h3>${title}</h3><p>${esc(prompt)}</p></li>`).join("")}</ol>`;
}

export async function compassView(ctx) {
  const stepId = Number(ctx.params[0]);
  const endpoint = `/pathway-topics/${stepId}/compass`;
  let data = await api(endpoint);
  ctx.render(`<div class="back-link">${linkTo(`/pathways/${data.pathway_id}`, "Back to pathway", "back")}</div>
    <div class="compass-heading">${heading("Study Compass", data.topic)}<span class="chakra" aria-hidden="true"></span></div>
    <section id="compass-${stepId}" class="panel pad compass-panel" aria-label="Plan a study session">
      <div class="compass-controls">
        <fieldset class="compass-time"><legend>Time for this session</legend>
          <div>${Object.keys(minutesBySession).map(minutes => `<label><input type="radio" name="compass-time" value="${minutes}"${minutes === "30" ? " checked" : ""}> <span>${minutes} min</span></label>`).join("")}</div>
        </fieldset>
        <div class="actions"><label class="checkbox" id="compass-preview-control"><input type="checkbox" id="compass-backup"> Preview without this book</label>
          <button class="button secondary compact" type="button" data-action="compass-refresh">${icon("refresh", true)} Refresh availability</button></div>
      </div>
      <div class="compass-focus"></div>
      <div id="compass-plan" aria-live="polite"></div>
      <div class="actions compass-return">
        ${linkTo(`/pathways/revision/${stepId}`, "Last-hour revision", "clock", "button secondary")}
        ${data.quiz_available ? linkTo(`/pathways/quiz/${stepId}`, "Take topic quiz", "arrow", "button primary") : ""}</div>
    </section>`);

  const panel = document.getElementById(`compass-${stepId}`);
  if (!panel) return;
  const preview = panel.querySelector("#compass-backup");
  const previewControl = panel.querySelector("#compass-preview-control");
  const plan = panel.querySelector("#compass-plan");
  const focus = panel.querySelector(".compass-focus");
  function draw() {
    previewControl.hidden = !data.resources.length;
    if (previewControl.hidden) preview.checked = false;
    const minutes = Number(panel.querySelector('input[name="compass-time"]:checked').value);
    focus.innerHTML = `<strong>${data.review_focus.length ? "Revisit from your last quiz" : "Focus for this topic"}</strong>
      <div class="tags">${(data.review_focus.length ? data.review_focus : [data.topic]).map(concept => badge(concept, "neutral")).join("")}</div>`;
    plan.innerHTML = planView(data, minutes, preview.checked);
  }
  panel.addEventListener("change", draw);
  ctx.actions("compass-refresh", async () => {
    data = await api(endpoint);
    preview.checked = false;
    draw();
  });
  draw();
}
