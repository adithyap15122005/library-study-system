import { api } from "./api.js";
import { motivationQuotes } from "./motivation-quotes.js";
import { esc, field, heading, icon, linkTo, option } from "./ui.js";

const phases = [
  { minutes: 10, title: "Scan the poster", instruction: "Read the key ideas and circle what you need to revisit." },
  { minutes: 20, title: "Test your recall", instruction: "Answer the cards from memory and repeat the ones you miss." },
  { minutes: 20, title: "Work an example", instruction: "Make a new example for a difficult concept and check your steps." },
  { minutes: 10, title: "Teach it back", instruction: "Explain the topic aloud, then write down any gaps that remain." },
];
const sessionSeconds = phases.reduce((total, phase) => total + phase.minutes * 60, 0);
const spotifyTracks = "https://open.spotify.com/embed/track/";
const motivationTracks = [
  { id: "0d54B7VI12WOMK8AoIWllf", title: "Aashayein", credit: "Iqbal" },
  { id: "3FHl1QYu76zguwjqhqcglX", title: "Kar Har Maidaan Fateh", credit: "Sanju" },
  { id: "2OcxNMOZ48Li80BC4kDkHU", title: "Shaabaashiyaan", credit: "Mission Mangal" },
  { id: "7G8l3xa2mdujMR6MfI7DrW", title: "Zinda", credit: "Bhaag Milkha Bhaag" },
  { id: "7GjfRKsWOScFTXoX8s0Ln4", title: "Challa", credit: "Uri: The Surgical Strike" },
  { id: "1L3wQFwMM5SOsukSwOAazK", title: "Jigra", credit: "Uri: The Surgical Strike" },
  { id: "0mOagLsrXw6ZhFDKj6KGru", title: "Yeh Hausle", credit: "83" },
  { id: "5IpnD5kgMbIcFv5JBzPWfa", title: "Hall of Fame", credit: "The Script feat. will.i.am" },
  { id: "7o1yzUVkQt2Gto5yYvzo2T", title: "Lakshya", credit: "Lakshya" },
  { id: "2Pz5AvMnS76oo3UI1a8Vm7", title: "Jeetega Jeetega", credit: "83 · Film version" },
  { id: "1w6XiTEJCIILDTV2wyP6fT", title: "Give Me Some Sunshine", credit: "3 Idiots" },
  { id: "5Ry67OqwCxKbswCxcPHcg9", title: "Dangal", credit: "Dangal" },
];

function sessionTimer(section, storageKey) {
  const clock = section.querySelector(".revision-clock");
  const toggle = section.querySelector("[data-timer-toggle]");
  const restart = section.querySelector("[data-timer-restart]");
  const progress = section.querySelector("progress");
  const notice = section.querySelector("[role=status]");
  const stages = [...section.querySelectorAll(".revision-phase")];
  let seconds = sessionSeconds;
  let endsAt = 0;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (Number.isInteger(saved?.seconds) && saved.seconds >= 0 && saved.seconds <= sessionSeconds) seconds = saved.seconds;
    if (Number.isFinite(saved?.endsAt) && saved.endsAt > 0) endsAt = saved.endsAt;
  } catch {}

  function storeTimer() {
    try { sessionStorage.setItem(storageKey, JSON.stringify({ seconds, endsAt })); } catch {}
  }

  function displayTimer() {
    if (endsAt) {
      seconds = Math.max(0, Math.min(sessionSeconds, Math.ceil((endsAt - Date.now()) / 1000)));
      if (!seconds) {
        endsAt = 0;
        storeTimer();
      }
    }
    const elapsed = sessionSeconds - seconds;
    clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    clock.dateTime = `PT${seconds}S`;
    progress.value = elapsed;
    toggle.textContent = endsAt ? "Pause timer" : seconds === sessionSeconds ? "Start timer" : "Resume timer";
    toggle.hidden = seconds === 0;
    restart.hidden = seconds === sessionSeconds && !endsAt;
    let end = 0;
    let activePhase;
    stages.forEach((stage, index) => {
      const start = end;
      end += phases[index].minutes * 60;
      if (start <= elapsed && elapsed < end) {
        stage.setAttribute("aria-current", "step");
        activePhase = phases[index].title;
      } else stage.removeAttribute("aria-current");
    });
    const message = activePhase ? `Current phase · ${activePhase}` : "Revision hour complete";
    if (notice.textContent !== message) notice.textContent = message;
  }

  toggle.addEventListener("click", () => {
    displayTimer();
    if (!seconds) return;
    endsAt = endsAt ? 0 : Date.now() + seconds * 1000;
    storeTimer();
    displayTimer();
  });
  restart.addEventListener("click", () => {
    seconds = sessionSeconds;
    endsAt = 0;
    storeTimer();
    displayTimer();
    toggle.focus();
  });
  displayTimer();
  const interval = window.setInterval(() => {
    if (section.isConnected) displayTimer();
    else clearInterval(interval);
  }, 1000);
}

function revisionSheet(data, type) {
  const poster = type === "poster";
  const title = poster ? "Revision poster" : "Recall cards";
  const entries = `<ol class="revision-sheet-list">${data.cards.map(card => `<li>
    <div class="revision-sheet-entry"><h4>${esc(card.title)}</h4>${poster && card.quiz_focus ? '<span class="badge warn">From your last quiz</span>' : ""}</div>
    <p>${esc(card.explanation)}</p>
    <p><strong>${data.topic_cards ? "Example" : "Self-check"}.</strong> ${esc(card.application)}</p>
  </li>`).join("")}</ol>`;
  return `<section id="revision-${type}" class="revision-sheet panel pad${poster ? " revision-detailed-poster" : " revision-print-only"}">
    <header class="revision-sheet-head"><div class="eyebrow">Folio · Last-hour revision</div>
      <h2>${title}</h2><p class="revision-sheet-topic">${esc(data.topic)}</p>
      ${poster && data.overview ? `<p class="revision-overview">${esc(data.overview)}</p>` : ""}</header>
    ${poster ? `<ul class="revision-sheet-phases" aria-label="Last-hour plan">${phases.map(phase => `<li><strong>${phase.minutes} min</strong> ${esc(phase.title)}</li>`).join("")}</ul>
      <h3 class="revision-poster-heading">${data.topic_cards ? "Core concepts" : "Review with your notes"}</h3>
      ${entries}${posterPractice(data)}`
      : `<p class="revision-sheet-note">Cover the explanation, recall it, then check the example.</p>${entries}`}
  </section>`;
}

function posterPractice(data) {
  const example = data.worked_example;
  const [first, second] = [...data.cards].sort((left, right) => Number(right.quiz_focus) - Number(left.quiz_focus));
  const recallQuestion = data.topic_cards ? `Explain ${first.title} and ${second.title} without looking. Give a new example of each.`
    : "Pick two ideas from your notes. Explain each in your own words and give an example.";
  return `<div class="revision-poster-practice">
    <section class="revision-poster-example"><h3 class="revision-poster-heading">${example ? "Worked example" : "Apply what you know"}</h3>
      ${example ? `<p>${esc(example.task)}</p>
        <ol>${example.steps.map(step => `<li>${esc(step)}</li>`).join("")}</ol><p><strong>Result.</strong> ${esc(example.result)}</p>`
        : `<p>${data.topic_cards ? `Start with this example about <strong>${esc(first.title)}</strong>. ${esc(first.application)} Change one detail and explain whether it still illustrates the same idea.`
          : "Redo a problem from class with the solution covered. Compare each step with your notes and explain any differences."}</p>`}
    </section>
    <section class="revision-poster-review"><h3 class="revision-poster-heading">Close the poster and recall</h3>
      <p>${esc(recallQuestion)}</p>
      <fieldset class="revision-ready-check"><legend>Ready check</legend>
        <label><input type="checkbox"> I can explain the key ideas from memory.</label>
        <label><input type="checkbox"> I can work through an example and check it.</label>
        <label><input type="checkbox"> I know what to review next.</label>
      </fieldset>
    </section>
  </div>`;
}

function startDeck(ctx, container, data, endpoint) {
  const cards = data.cards;
  const tally = container.querySelector(".revision-tally");
  const focusLabel = container.querySelector(".revision-focus-label");
  const title = container.querySelector(".revision-card-title");
  const answer = container.querySelector("#revision-answer");
  const reveal = container.querySelector("[data-revision-reveal]");
  const repeat = container.querySelector("[data-revision-repeat]");
  const ratingButtons = [...container.querySelectorAll("[data-action=revision-rate]")];
  const rank = card => card.rating === "again" ? 0 : card.quiz_focus ? 1 : 2;
  const ordered = list => [...list].sort((left, right) => rank(left) - rank(right));
  let queue = ordered(cards.filter(card => card.rating !== "known"));

  function displayCard() {
    const card = queue[0];
    tally.textContent = `${cards.filter(item => item.rating === "known").length} of ${cards.length} marked Got it`;
    focusLabel.textContent = card?.rating === "again" ? "Review again" : card?.quiz_focus ? "From your last quiz" : "";
    title.textContent = card ? data.topic_cards ? `Explain ${card.title}` : card.title : "Deck complete";
    answer.hidden = true;
    answer.replaceChildren();
    reveal.hidden = !card;
    reveal.setAttribute("aria-expanded", "false");
    repeat.hidden = Boolean(card);
    ratingButtons.forEach(button => { button.hidden = true; });
  }

  reveal.addEventListener("click", () => {
    const card = queue[0];
    if (!card) return;
    answer.innerHTML = `<p>${esc(card.explanation)}</p><p><strong>${data.topic_cards ? "Example" : "Self-check"}.</strong> ${esc(card.application)}</p>`;
    answer.hidden = false;
    reveal.setAttribute("aria-expanded", "true");
    reveal.hidden = true;
    ratingButtons.forEach(button => { button.hidden = false; });
    answer.focus();
  });
  repeat.addEventListener("click", () => {
    queue = ordered(cards);
    displayCard();
    reveal.focus();
  });
  ctx.actions("revision-rate", async ({ rating }) => {
    const card = queue[0];
    if (!card || answer.hidden) return;
    ratingButtons.forEach(button => { button.disabled = true; });
    try {
      const saved = await api(`${endpoint}/${card.key}`, { method: "PUT", body: { rating } });
      card.rating = saved.rating;
      queue.shift();
      if (saved.rating === "again") queue.push(card);
      displayCard();
      (queue.length ? reveal : repeat).focus();
    } finally {
      ratingButtons.forEach(button => { button.disabled = false; });
    }
  });
  displayCard();
}

function motivationView() {
  const first = motivationTracks[0];
  const speakers = ["Athletes", "CEOs"].map(group => `<optgroup label="${group}">${motivationQuotes
    .filter(quote => quote.group === group)
    .map(quote => option(quote.name, quote.name, motivationQuotes[0].name)).join("")}</optgroup>`).join("");
  return `<section class="revision-music panel pad" aria-label="Motivation">
    <header class="revision-music-heading"><span class="icon-frame">${icon("music")}</span><div>
      <h2>Motivation break</h2></div></header>
    ${field("Choose a song", `<select class="revision-track">${motivationTracks.map(track => option(track.id, `${track.title} · ${track.credit}`, first.id)).join("")}</select>`)}
    <iframe class="revision-player" title="${esc(first.title)} audio player" src="${spotifyTracks}${first.id}" loading="lazy" allow="encrypted-media; picture-in-picture"></iframe>
    <div class="revision-quote-controls">
      ${field("Browse quotes", `<select class="revision-quote-speaker">${speakers}</select>`)}
      <button type="button" class="button secondary compact" data-action="revision-quote">Next quote ${icon("arrow", true)}</button>
    </div>
    <figure class="revision-quote" aria-live="polite"></figure>
  </section>`;
}

export async function revisionView(ctx) {
  const stepId = Number(ctx.params[0]);
  const endpoint = `/pathway-topics/${stepId}/revision`;
  const data = await api(endpoint);
  ctx.render(`<div id="revision-session-${stepId}" class="revision-session">
    <div class="back-link">${linkTo(`/pathways/${data.pathway_id}`, "Back to pathway", "back")}</div>
    <div class="compass-heading">${heading("Last-hour revision", data.topic)}<span class="chakra" aria-hidden="true"></span></div>
    <section class="revision-timer panel pad" aria-label="Revision timer">
      <div class="revision-timer-top"><div><p class="eyebrow">Time remaining</p><time class="revision-clock" datetime="PT1H">60:00</time></div>
        <div class="actions"><button type="button" class="button primary" data-timer-toggle>Start timer</button>
          <button type="button" class="button secondary" data-timer-restart hidden>Reset timer</button></div></div>
      <progress max="${sessionSeconds}" value="0" aria-label="Revision time elapsed"></progress>
      <p class="small muted revision-timer-status" role="status"></p>
      <ol class="revision-phases">${phases.map(phase => `<li class="revision-phase"><strong>${phase.minutes} min</strong>
        <h3>${esc(phase.title)}</h3><p>${esc(phase.instruction)}</p></li>`).join("")}</ol>
    </section>
    <div class="revision-layout">
      <div class="stack"><section class="revision-deck panel pad" aria-label="Recall cards">
        <header class="revision-deck-head"><h2>Recall cards</h2><span class="revision-tally badge neutral" role="status"></span></header>
        ${data.topic_cards ? "" : '<p class="small muted revision-notes-hint">Use your notes to fill in these prompts for this topic.</p>'}
        <article class="revision-card"><span class="revision-focus-label badge warn"></span><h3 class="revision-card-title"></h3>
          <div id="revision-answer" class="revision-answer" tabindex="-1" hidden></div>
          <div class="actions"><button type="button" class="button primary" data-revision-reveal aria-controls="revision-answer" aria-expanded="false">Reveal answer</button>
            <button type="button" class="button secondary" data-action="revision-rate" data-rating="again" hidden>Review again</button>
            <button type="button" class="button primary" data-action="revision-rate" data-rating="known" hidden>Got it</button>
            <button type="button" class="button secondary" data-revision-repeat hidden>Review all cards</button></div>
        </article>
        <div class="actions revision-deck-actions">
          <button type="button" class="button secondary compact" data-action="revision-print" data-sheet="cards">Print revision cards</button>
          ${data.quiz_available ? linkTo(`/pathways/quiz/${stepId}`, "Take topic quiz") : ""}</div>
      </section>
      ${motivationView()}</div>
      <div>${revisionSheet(data, "poster")}
        <button type="button" class="button secondary compact revision-poster-action" data-action="revision-print" data-sheet="poster">Print poster</button></div>
    </div>
    ${revisionSheet(data, "cards")}
  </div>`);

  const session = document.getElementById(`revision-session-${stepId}`);
  if (!session) return;
  sessionTimer(session.querySelector(".revision-timer"), `folio:revision:${ctx.user.user_id}:${stepId}`);
  startDeck(ctx, session.querySelector(".revision-deck"), data, endpoint);
  ctx.actions("revision-print", ({ sheet }) => {
    document.body.dataset.revisionPrint = sheet;
    try { window.print(); } finally { delete document.body.dataset.revisionPrint; }
  });
  const trackSelect = session.querySelector(".revision-track");
  const player = session.querySelector(".revision-player");
  trackSelect.addEventListener("change", () => {
    const track = motivationTracks.find(item => item.id === trackSelect.value);
    if (!track) return;
    player.title = `${track.title} audio player`;
    player.src = spotifyTracks + track.id;
  });
  const figure = session.querySelector(".revision-quote");
  const speaker = session.querySelector(".revision-quote-speaker");
  let quoteIndex = 0;
  function showQuote() {
    const { text, name, role, source } = motivationQuotes[quoteIndex];
    speaker.value = name;
    figure.innerHTML = `<blockquote>“${esc(text)}”</blockquote><figcaption><strong>${esc(name)}</strong> · ${esc(role)}
      <a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Source</a></figcaption>`;
  }
  ctx.actions("revision-quote", () => {
    quoteIndex = (quoteIndex + 1) % motivationQuotes.length;
    showQuote();
  });
  speaker.addEventListener("change", () => {
    const selected = motivationQuotes.findIndex(quote => quote.name === speaker.value);
    if (selected === -1) return;
    quoteIndex = selected;
    showQuote();
  });
  showQuote();
}
