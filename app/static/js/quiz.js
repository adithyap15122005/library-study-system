import { api } from "./api.js";
import { esc, heading, icon, linkTo } from "./ui.js";

function questionView(item) {
  return `<fieldset class="quiz-question">
    <legend><span class="quiz-number">${item.number}</span><span>${esc(item.prompt)}</span></legend>
    <div class="quiz-options">${item.choices.map((choice, index) => `<label>
      <input type="radio" name="answer-${item.number}" value="${index + 1}" required>
      <span class="quiz-letter" aria-hidden="true">${"ABCD"[index]}</span><span>${esc(choice)}</span></label>`).join("")}</div>
  </fieldset>`;
}

function resultView(ctx, topic, back, stepId, grade, pathway) {
  const remaining = 12 - grade.correct;
  const next = pathway.steps.find(step => step.state === "available");
  ctx.render(`<div class="back-link">${linkTo(back, "Back to pathway", "back")}</div>
    <section class="quiz-result panel pad" role="status" tabindex="-1">
      <span class="quiz-result-mark">${icon(grade.passed ? "check" : "book")}</span>
      <p class="small muted">${esc(topic)}</p><h1>${grade.passed ? "Quiz passed" : "Keep practising"}</h1>
      <strong class="quiz-score">${esc(grade.percent)}%</strong>
      <p>${grade.correct} out of ${grade.total} correct · 80% required</p>
      <p class="muted">${grade.passed
        ? (next ? `Completed in your progress ledger. Next up: ${esc(next.name)}.` : "This step is recorded in your progress ledger.")
        : `You need ${remaining} more correct ${remaining === 1 ? "answer" : "answers"} to unlock the next step.`}</p>
      <div class="actions">${grade.passed
        ? linkTo(back, "Continue pathway", "arrow", "button primary")
        : linkTo(`/pathways/compass/${stepId}`, "Review with Study Compass", "path", "button primary")}
        ${linkTo(`/pathways/revision/${stepId}`, "Revision cards", "clock", "button secondary")}
        ${grade.passed ? "" : '<button type="button" class="button secondary" data-action="retry-quiz">Try again</button>'}
        ${grade.passed ? "" : linkTo(back, "Review topic", "back", "button secondary")}</div>
    </section>`);
  ctx.actions("retry-quiz", async () => ctx.go(`/pathways/quiz/${stepId}`, true));
  document.querySelector(".quiz-result")?.focus();
  window.scrollTo(0, 0);
}

export async function quizView(ctx) {
  const stepId = Number(ctx.params[0]);
  const base = `/pathway-topics/${stepId}`;
  const { topic, pathway_id, questions, passing_percent, challenge } = await api(`${base}/quiz`);
  const back = `/pathways/${Number(pathway_id)}`;
  const groups = ["Easy", "Medium", "Tough"];
  ctx.render(`<div class="back-link">${linkTo(back, "Back to pathway", "back")}</div>
    ${heading(topic, `Topic quiz · Answer all 15 questions and score ${passing_percent}% to continue.`)}
    <div class="quiz-layout">
      <form class="form quiz-form" id="topic-quiz">
        ${groups.map((group, index) => `<section class="quiz-group panel pad" id="quiz-${group.toLowerCase()}">
          <header class="quiz-group-head"><span class="quiz-level quiz-level-${index}">${esc(group)}</span>
          <h2>${["Key concepts", "Apply what you know", "Connect the concepts"][index]}</h2></header>
          ${questions.filter(item => item.level === group).map(questionView).join("")}</section>`).join("")}
        <div class="quiz-submit panel pad"><div class="form-message" role="alert"></div>
          <button type="submit" class="button primary">Submit quiz ${icon("arrow", true)}</button></div>
      </form>
      <aside class="quiz-sidebar panel pad" aria-label="Quiz progress">
        <h2>Your answers</h2><progress id="quiz-progress" max="15" value="0" aria-label="Answered questions"></progress>
        <p class="small muted" id="quiz-answered" role="status">0 of 15 answered</p>
        <nav aria-label="Quiz sections">${groups.map(group => `<button type="button" data-action="quiz-jump" data-group="${group.toLowerCase()}">${esc(group)} <span>5 questions</span></button>`).join("")}</nav>
      </aside>
    </div>`);
  document.getElementById("topic-quiz")?.addEventListener("change", event => {
    const count = event.currentTarget.querySelectorAll("input:checked").length;
    document.getElementById("quiz-progress").value = count;
    document.getElementById("quiz-answered").textContent = `${count} of 15 answered`;
  });
  ctx.actions("quiz-jump", ({ group }) => {
    const section = document.getElementById(`quiz-${group}`);
    section?.scrollIntoView();
    section?.querySelector("input")?.focus({ preventScroll: true });
  });
  ctx.form("topic-quiz", async values => {
    const answers = questions.map(item => Number(values.get(`answer-${item.number}`)));
    const { grade, pathway } = await api(`${base}/complete`, { method: "POST", body: { challenge, answers } });
    resultView(ctx, topic, back, stepId, grade, pathway);
  });
}
