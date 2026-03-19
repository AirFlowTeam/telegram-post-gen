import httpx
import json
import os
from dotenv import load_dotenv

load_dotenv()

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

MODEL_WRITER = "anthropic/claude-sonnet-4-6"
MODEL_RESEARCH = "perplexity/sonar-pro"

HEADERS = {
    "Authorization": f"Bearer {OPENROUTER_API_KEY}",
    "Content-Type": "application/json",
}

LENGTH_TARGETS = {
    "короткий": {"target": 500, "min": 350, "max": 700},
    "средний":  {"target": 1000, "min": 750, "max": 1350},
    "длинный":  {"target": 2000, "min": 1500, "max": 2600},
}

LENGTH_ADJUST_PROMPT = """Пост для Telegram получился {too_long_or_short} — {current} символов вместо {target}.

{action_instruction}

Текст:
{post}

Целевая длина: около {target} символов.
Верни ТОЛЬКО исправленный текст, без комментариев."""

CLARIFYING_PROMPT = """Ты помогаешь автору написать пост для Telegram-канала.

Пользователь описал тему поста:
{context}

Стиль: {style}
Длина: {length}

Задай 2-3 уточняющих вопроса, которые помогут написать более точный и интересный пост.
Вопросы должны быть конкретными и по делу. Не задавай общих вопросов типа "расскажи подробнее".

Верни ТОЛЬКО список вопросов, каждый с новой строки, без нумерации и лишних слов."""

RESEARCH_PROMPT = """Найди актуальную информацию, факты и источники по теме:
{context}

Уточнения от автора:
{answers}

Требования к источникам:
- Только авторитетные: научные исследования, официальная статистика, крупные СМИ (Reuters, РБК, Коммерсант и т.д.)
- Формат данных: конкретные цифры с указанием источника и года — например, "72% сотрудников по данным McKinsey (2024)"
- Не использовать личные блоги, анонимные сайты, неподтверждённые данные
- Если надёжных источников по теме нет — честно написать об этом

Верни выжимку: ключевые факты с цифрами, каждый источник на отдельной строке в формате: [Название источника](URL) — год."""

HOOKS_PROMPT = """Ты опытный автор Telegram-каналов. Напиши 3 варианта хука (первого предложения/абзаца) для поста.

Тема: {context}
Стиль: {style}
Ответы на уточнения: {answers}
{research_block}{examples_block}

Требования к хукам:
- Каждый должен цеплять внимание с первых слов
- Разные по подходу (вопрос, факт, провокация, история и т.д.)
- Подходят для стиля: {style}
- Длина каждого: 1-3 предложения

Запрещено начинать с шаблонов: "В мире, где...", "В эпоху...", "В современном мире...", "Сегодня, когда...", "Мы живём в то время...".

Верни РОВНО 3 варианта. Разделяй их строкой "---".
Без нумерации, без пояснений — только сами хуки."""

POST_PROMPT = """Ты опытный автор Telegram-каналов. Напиши готовый пост.

Тема: {context}
Стиль: {style}
Длина: {length}
Ответы автора на уточнения: {answers}
Выбранный хук: {hook}
{research_block}{examples_block}

Стили:
- минималистичный: коротко, по делу, без воды, простые предложения
- научный: факты, логика, ссылки на данные, без эмоций
- разговорный: как будто пишешь другу, живо, с юмором можно
- провокационный: резкие тезисы, вызов, нестандартный взгляд
- экспертный: глубокий разбор, профессиональный тон, термины уместны, опора на опыт и данные
- новостной: факты на первом месте, нейтральный тон, важное — в начале, без личных оценок

Длина (соблюдай строго):
- короткий: 400-550 символов
- средний: 900-1100 символов
- длинный: 1800-2200 символов

Правила живого текста:
- Абзацы разной длины — пусть текст дышит неравномерно
- Не строй тройные структуры (три пункта, три вывода — слишком предсказуемо)
- Запрещённые фразы: "важно отметить", "следует подчеркнуть", "в заключение", "таким образом", "подводя итог", "нельзя не отметить"
- Запрещённые зачины абзацев: "В мире, где...", "В эпоху...", "В современном мире...", "Сегодня, когда..."

{formatting_note}

Начни пост с выбранного хука. Не добавляй заголовок отдельно.
Верни ТОЛЬКО текст поста, без комментариев и пояснений."""

HUMANIZE_PROMPT = """Перед тобой черновик поста для Telegram. Твоя задача — сделать его живым и человечным, убрать AI-паттерны.

Черновик:
{post}

Что нужно исправить:
- Убрать клише: "важно отметить", "следует подчеркнуть", "в заключение", "таким образом", "подводя итог", "нельзя не отметить", "стоит отметить"
- Убрать шаблонные зачины: "В мире, где...", "В эпоху...", "В современном мире...", "Сегодня, когда..."
- Сломать предсказуемые тройные структуры — пусть мыслей будет 2 или 4, или они идут неравномерно
- Выровнять длину абзацев — они должны быть разными, не одинаковыми
- Сохранить смысл, стиль и все ключевые идеи автора — только шлифовка, не переписывание
- Если в тексте есть Telegram-разметка (*жирный*, _курсив_) — сохранить её

Верни ТОЛЬКО исправленный текст, без комментариев."""

REFINE_PROMPT = """Вот пост для Telegram-канала:

{post}

Инструкция по правке от автора:
{instruction}

Внеси правки согласно инструкции. Сохрани стиль и структуру там, где это не противоречит правке.
Верни ТОЛЬКО исправленный текст поста, без комментариев."""


async def stream_openrouter(model: str, prompt: str):
    """Async-генератор: отдаёт куски текста из стримингового ответа OpenRouter."""
    async with httpx.AsyncClient(timeout=120.0) as client:
        async with client.stream(
            "POST",
            OPENROUTER_URL,
            headers=HEADERS,
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "stream": True,
            },
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line or not line.startswith("data: "):
                    continue
                data_str = line[6:]
                if data_str == "[DONE]":
                    break
                try:
                    data = json.loads(data_str)
                    content = data["choices"][0]["delta"].get("content", "")
                    if content:
                        yield content
                except (json.JSONDecodeError, KeyError, IndexError):
                    continue


async def stream_generate_post(
    context: str,
    style: str,
    length: str,
    answers: str,
    hook: str,
    research: str = "",
    use_emoji: bool = False,
    examples: str = "",
    use_formatting: bool = False,
):
    """Генератор NDJSON-строк для /api/generate (два прохода: черновик + humanize)."""
    emoji_note = "\nЭмодзи: использовать умеренно — 2-3 штуки в тексте для акцентов." if use_emoji else "\nЭмодзи: не использовать."
    formatting_note = "\nФорматирование: используй *жирный* для ключевых тезисов и _курсив_ для важных акцентов. Умеренно — 3-5 раз по тексту." if use_formatting else "\nФорматирование: обычный текст, без markdown-разметки."
    research_block = f"Материалы из поиска источников:\n{research}" if research else ""
    examples_block = f"\nПримеры постов автора (ориентируйся на ритм, тон и стиль подачи):\n{examples}" if examples else ""
    draft_prompt = POST_PROMPT.format(
        context=context,
        style=style,
        length=length,
        answers=answers,
        hook=hook,
        research_block=research_block,
        examples_block=examples_block,
        formatting_note=formatting_note,
    ) + emoji_note

    yield json.dumps({"type": "phase", "label": "Пишу черновик..."}) + "\n"

    draft_parts = []
    async for chunk in stream_openrouter(MODEL_WRITER, draft_prompt):
        draft_parts.append(chunk)
        yield json.dumps({"type": "chunk", "content": chunk}) + "\n"

    draft = "".join(draft_parts)

    yield json.dumps({"type": "phase", "label": "Полирую текст..."}) + "\n"

    humanize_prompt = HUMANIZE_PROMPT.format(post=draft) + emoji_note
    humanize_parts = []
    async for chunk in stream_openrouter(MODEL_WRITER, humanize_prompt):
        humanize_parts.append(chunk)
        yield json.dumps({"type": "chunk", "content": chunk}) + "\n"

    humanized = "".join(humanize_parts)

    lt = LENGTH_TARGETS.get(length)
    if lt and not (lt["min"] <= len(humanized) <= lt["max"]):
        too_long = len(humanized) > lt["max"]
        action_instruction = (
            "Сократи текст: убери менее важные детали, повторы, лишние абзацы. Сохрани ключевые идеи и стиль."
            if too_long else
            "Расширь текст: добавь детали, конкретный пример или развей одну из мыслей подробнее."
        )
        adjust_prompt = LENGTH_ADJUST_PROMPT.format(
            too_long_or_short="слишком длинным" if too_long else "слишком коротким",
            current=len(humanized),
            target=lt["target"],
            action_instruction=action_instruction,
            post=humanized,
        ) + emoji_note + formatting_note

        yield json.dumps({"type": "phase", "label": "Подгоняю длину..."}) + "\n"
        async for chunk in stream_openrouter(MODEL_WRITER, adjust_prompt):
            yield json.dumps({"type": "chunk", "content": chunk}) + "\n"

    yield json.dumps({"type": "done"}) + "\n"


async def stream_refine_post(post: str, instruction: str):
    """Генератор NDJSON-строк для /api/refine (один проход)."""
    prompt = REFINE_PROMPT.format(post=post, instruction=instruction)

    yield json.dumps({"type": "phase", "label": "Правлю пост..."}) + "\n"

    async for chunk in stream_openrouter(MODEL_WRITER, prompt):
        yield json.dumps({"type": "chunk", "content": chunk}) + "\n"

    yield json.dumps({"type": "done"}) + "\n"


async def call_openrouter(model: str, prompt: str) -> str:
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            OPENROUTER_URL,
            headers=HEADERS,
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
            },
        )
        response.raise_for_status()
        return response.json()["choices"][0]["message"]["content"].strip()


async def get_clarifying_questions(context: str, style: str, length: str) -> list[str]:
    prompt = CLARIFYING_PROMPT.format(context=context, style=style, length=length)
    result = await call_openrouter(MODEL_WRITER, prompt)
    questions = [q.strip() for q in result.split("\n") if q.strip()]
    return questions


async def do_research(context: str, answers: str) -> str:
    prompt = RESEARCH_PROMPT.format(context=context, answers=answers)
    return await call_openrouter(MODEL_RESEARCH, prompt)


async def get_hooks(context: str, style: str, answers: str, research: str = "", examples: str = "") -> list[str]:
    research_block = f"Материалы из поиска источников:\n{research}" if research else ""
    examples_block = f"\nПримеры постов автора (ориентируйся на ритм, тон и стиль подачи):\n{examples}" if examples else ""
    prompt = HOOKS_PROMPT.format(
        context=context,
        style=style,
        answers=answers,
        research_block=research_block,
        examples_block=examples_block,
    )
    result = await call_openrouter(MODEL_WRITER, prompt)
    hooks = [h.strip() for h in result.split("---") if h.strip()]
    return hooks
