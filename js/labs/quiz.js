(() => {
  "use strict";

  // Lesson quizzes. Each [data-quiz] element holds its questions in a
  // <script type="application/json"> child:
  // { "questions": [{ "q": "…", "choices": ["…"], "answer": 1, "explain": "…" }] }
  // Answering every question on the page correctly lights the "scholar" badge.
  const quizzes = [];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function mount(root, quizIndex) {
    const source = root.querySelector('script[type="application/json"]');
    let data;
    try {
      data = JSON.parse(source?.textContent ?? "");
    } catch {
      return;
    }
    const questions = Array.isArray(data?.questions) ? data.questions : [];
    if (!questions.length) return;
    const host = root.querySelector(".quiz-body") ?? root;
    const score = root.querySelector("[data-quiz-score]");
    const live = el("p", "sr-only");
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    const state = { solved: new Set(), answered: new Set(), total: questions.length };
    quizzes.push(state);

    const result = el("div", "quiz-result");
    result.hidden = true;
    const resultIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    resultIcon.setAttribute("class", "icon");
    resultIcon.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `${globalThis.MarbleProgress?.SPRITE ?? "/img/sprite.svg"}#i-star`);
    resultIcon.append(use);
    const resultTitle = el("strong", "", "全部答對！");
    const resultText = el("p", "", "");
    result.append(resultIcon, resultTitle, resultText);

    const fieldsets = questions.map((question, index) => {
      const fieldset = el("fieldset", "quiz-q");
      const legend = el("legend");
      legend.append(el("span", "quiz-no", String(index + 1)), document.createTextNode(question.q));
      const choices = el("div", "quiz-choices");
      const feedback = el("p", "quiz-feedback");
      const name = `quiz-${quizIndex}-${index}`;
      const labels = question.choices.map((choice, choiceIndex) => {
        const label = el("label", "quiz-choice");
        const input = el("input");
        input.type = "radio";
        input.name = name;
        input.value = String(choiceIndex);
        label.append(input, el("span", "", choice));
        input.addEventListener("change", () => answer(index, choiceIndex));
        choices.append(label);
        return label;
      });
      fieldset.append(legend, choices, feedback);
      return { fieldset, labels, feedback };
    });

    function answer(index, choiceIndex) {
      const question = questions[index];
      const { labels, feedback } = fieldsets[index];
      const correct = choiceIndex === question.answer;
      labels.forEach((label, i) => {
        label.classList.toggle("is-correct", correct && i === choiceIndex);
        label.classList.toggle("is-wrong", !correct && i === choiceIndex);
      });
      feedback.className = `quiz-feedback ${correct ? "is-correct" : "is-wrong"}`;
      feedback.replaceChildren(el("b", "", correct ? "答對了！" : "再想想。"), document.createTextNode(` ${correct ? question.explain ?? "" : question.hint ?? "回到課文找找線索，再試一次。"}`));
      live.textContent = correct ? `第 ${index + 1} 題答對了。` : `第 ${index + 1} 題答錯了，可以再選一次。`;
      state.answered.add(index);
      if (correct) state.solved.add(index);
      else state.solved.delete(index);
      refresh();
    }

    function refresh() {
      if (score) score.innerHTML = `答對 <b>${state.solved.size}</b> / ${state.total}`;
      const perfect = state.solved.size === state.total;
      result.hidden = !perfect;
      if (!perfect) return;
      resultText.textContent = "你已經掌握這一課的重點。到工坊裡實際搭一條軌道驗證看看吧！";
      live.textContent = "全部答對！";
      if (quizzes.every((quiz) => quiz.solved.size === quiz.total)) {
        const unlocked = globalThis.MarbleProgress?.unlock("scholar");
        if (unlocked) resultText.textContent = "你已經掌握這一課的重點，點亮了「物理學徒」徽章！";
      }
    }

    const actions = el("div", "quiz-actions");
    const resetButton = el("button", "btn btn--sm btn--ghost", "重新作答");
    resetButton.type = "button";
    resetButton.addEventListener("click", () => {
      state.solved.clear();
      state.answered.clear();
      for (const { fieldset, labels, feedback } of fieldsets) {
        fieldset.querySelectorAll("input").forEach((input) => { input.checked = false; });
        labels.forEach((label) => label.classList.remove("is-correct", "is-wrong"));
        feedback.className = "quiz-feedback";
        feedback.textContent = "";
      }
      live.textContent = "已清除作答。";
      refresh();
    });
    actions.append(resetButton);

    host.append(...fieldsets.map(({ fieldset }) => fieldset), result, actions, live);
    refresh();
  }

  function init() { document.querySelectorAll("[data-quiz]").forEach(mount); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
