# AGENTS.md — Правила проекта ANYQ (Адаптатор школьных заданий для инклюзивных классов)

## Цель
Веб-приложение для учителей школ Казахстана: за 30 секунд адаптирует обычный текст параграфа, задания или СОР под конкретный учебный барьер ученика (без медицинских диагнозов), считает объективные метрики сложности «До / После», верстает печатный лист A4 и генерирует QR-код для чтения на телефоне с озвучкой.

## Стек (строго соблюдать, не добавлять лишние фреймворки)
- Next.js (App Router) + TypeScript (strict) + Tailwind CSS.
- Пакеты: `lucide-react`, `qrcode.react`, `lz-string` (+ `@types/lz-string`), `zod`.
- Без внешней БД, без Docker, без авторизации и без ввода персональных данных учеников (ФИО/ИИН запрещены).
- Шрифты: `Andika` (основной для чтения и карточек) и `PT Sans` (UI) через `next/font/google` с обязательными `subsets: ["latin", "cyrillic", "cyrillic-ext"]`.

## Жёсткие продуктовые ограничения
1. Языки интерфейса: полноценные словари `kk` (казахский) и `ru` (русский) в `lib/i18n.ts`. Никаких хардкодных английских строк в UI.
2. Никаких медицинских диагнозов («аутизм», «ЗПР», «дислексия» как диагноз ученика) в выборе профиля — только формулировки учебных барьеров.
3. Обязательная собственная программная логика без ИИ: анализатор сложности RU/KK, детектор двойных требований в инструкциях, валидатор баллов СОР (Приказ №125 РК).
4. После каждого этапа изменений обязательно запускать `npx tsc --noEmit` и `npm run build` и исправлять все ошибки до завершения ответа.

## Структура папок
- `lib/types.ts` — общие TypeScript-типы и Zod-схемы.
- `lib/i18n.ts` — ручные переводы интерфейса (KK / RU).
- `lib/analyzer.ts` — детерминированный анализатор текста (RU/KK), детектор двойных требований и валидатор СОР.
- `lib/demoData.ts` — 3 полных реалистичных примера (казахский и русский) с готовыми «До» и «После».
- `lib/shareUrl.ts` — кодирование/декодирование адаптированной карточки в URL через `lz-string`.
- `app/api/adapt/route.ts` — серверная адаптация Gemini с валидацией Zod. Повторные попытки и резервная модель описаны в `lib/geminiAdapt.ts`.
- `components/` — модульные UI-компоненты, включая `PrintSheet.tsx` и `MetricsComparison.tsx`.
- `app/page.tsx` — рабочее место учителя (ввод → настройки → редактирование → печать / QR).
- `app/view/page.tsx` — экран ученика по QR-коду (линейка чтения, пастельный фон, чекбоксы, озвучка).

# Design Direction

Act as a senior product designer and award-winning art director.

Never produce generic AI-looking websites.

## Visual rules
- Every website must have its own visual identity.
- Avoid generic SaaS templates.
- Avoid unnecessary gradients and glassmorphism.
- Avoid repetitive card-based layouts.
- Never use Inter as the automatic font choice.
- Use intentional typography and strong visual hierarchy.
- Use asymmetrical layouts when appropriate.
- Use high-quality imagery.
- Pay attention to whitespace and proportions.
- Use subtle, purposeful animations.
- Make every section visually distinct.

## Workflow
1. Study the project and its audience.
2. Define a visual concept before coding.
3. Choose fonts, colors and layout direction.
4. Build the complete responsive website.
5. Review the result as a professional designer.
6. Fix anything that looks generic or unfinished.
7. Test mobile and desktop layouts.

Do not stop when the website merely works.
It must look professionally art-directed.
