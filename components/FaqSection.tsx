"use client";

import { useEffect, useState } from "react";

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  imageUrl?: string | null;
  order: number;
}

export default function FaqSection({ isAdmin = false }: { isAdmin?: boolean }) {
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [adding, setAdding] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  function load() {
    fetch("/api/faq")
      .then((r) => r.json())
      .then(setFaqs)
      .catch(() => setFaqs([]));
  }

  useEffect(load, []);

  async function submitFaq(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/faq", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, answer, imageUrl: imageUrl || null, order: faqs.length }),
    });
    setQuestion("");
    setAnswer("");
    setImageUrl("");
    setAdding(false);
    load();
  }

  return (
    <div className="max-w-2xl mx-auto px-4">
      <h2 className="text-xl font-bold mb-4">FAQ</h2>
      <div className="space-y-3">
        {faqs.map((faq) => (
          <details key={faq.id} className="card-frame">
            <summary className="card-inner p-4 cursor-pointer text-sm font-medium list-none">
              {faq.question}
            </summary>
            <div className="px-4 pb-4 text-sm text-zinc-400">
              <p>{faq.answer}</p>
              {faq.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={faq.imageUrl} alt="" className="mt-3 rounded-md max-h-48 object-cover" />
              )}
            </div>
          </details>
        ))}
      </div>

      {isAdmin && (
        <div className="mt-6">
          {!adding ? (
            <button
              onClick={() => setAdding(true)}
              aria-label="Add FAQ item"
              className="focus-ring h-10 w-10 rounded-full bg-amethyst text-lg font-bold hover:bg-amethyst-dim transition-colors"
            >
              +
            </button>
          ) : (
            <form onSubmit={submitFaq} className="card-frame mt-3">
              <div className="card-inner p-4 space-y-3">
                <input
                  placeholder="Question"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  required
                  className="focus-ring w-full rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm"
                />
                <textarea
                  placeholder="Answer"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  required
                  rows={3}
                  className="focus-ring w-full rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm"
                />
                <input
                  placeholder="Optional image URL"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  className="focus-ring w-full rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="focus-ring rounded-md bg-amethyst hover:bg-amethyst-dim px-4 py-2 text-sm font-medium"
                  >
                    Add FAQ
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdding(false)}
                    className="focus-ring rounded-md border border-zinc-700 px-4 py-2 text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
