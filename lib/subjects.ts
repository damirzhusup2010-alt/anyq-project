import type { Card, Language } from "./types";

export const subjects: Record<string,string> = {
  "Казахский язык и литература": "Қазақ тілі мен әдебиеті",
  "Русский язык и литература": "Орыс тілі мен әдебиеті",
  "Английский язык": "Ағылшын тілі",
  "Математика": "Математика",
  "Алгебра": "Алгебра",
  "Геометрия": "Геометрия",
  "Естествознание": "Жаратылыстану",
  "Физика": "Физика",
  "Химия": "Химия",
  "Биология": "Биология",
  "География": "География",
  "История Казахстана": "Қазақстан тарихы",
  "Всемирная история": "Дүниежүзі тарихы",
  "Информатика": "Информатика",
  "Познание мира": "Дүниетану"
};

export function sheetMeta(card: Card, lang: Language) {
  const subject = card.subject && lang === "kk" && Object.hasOwn(subjects,card.subject) ? subjects[card.subject] : card.subject;
  return [subject, card.grade && (lang === "kk" ? card.grade + "-сынып" : card.grade + " класс")].filter(Boolean).join(" · ");
}
