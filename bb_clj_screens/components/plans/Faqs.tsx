"use client";
import { assumed, copy } from "@/lib/journey";
import { ChevronDown } from "../icons";

/** FAQ accordion. Questions are from screenshot 04; answers are ASSUMED (not captured). */
export function Faqs({ questions = copy.faqQuestions, testIdPrefix = "faq" }: { questions?: string[]; testIdPrefix?: string }) {
  const answers = assumed.faqAnswers as Record<string, string>;
  return (
    <section className="faqs" aria-labelledby="faq-title">
      <h2 id="faq-title">{copy.faqTitle}</h2>
      {questions.map((q, i) => (
        <details key={q} data-testid={`${testIdPrefix}-${i + 1}`}>
          <summary data-testid={`${testIdPrefix}-${i + 1}-toggle`}><ChevronDown /> {q}</summary>
          <p className="answer">{answers[q] ?? "Answer not captured in the source material."}</p>
        </details>
      ))}
    </section>
  );
}
