"""Context-aware intent and relevance classifier.

The latest message is scored together with the conversation, not blocked by a
keyword list. A learning request that continues an earlier career thread stays
in scope. A joke or a weather question does not become relevant just because
the word "job" appears.

Safety and distress are a separate policy and are decided before relevance.
"""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Classification:
    category: str
    task: str
    reason: str
    history_used: bool
    supportive: bool
    history_topics: tuple[str, ...] = ()
    message_topics: tuple[str, ...] = ()
    simple_answer: str | None = None


TOPIC_TERMS: dict[str, tuple[str, ...]] = {
    "software": ("software", "developer", "programming", "coding", "programmer", "computer science"),
    "javascript": ("javascript", "typescript"),
    "python": ("python",),
    "design": ("design", "ux", "ui", "figma", "graphic"),
    "accounting": ("accounting", "accountant", "bookkeeping"),
    "business": ("business", "startup", "entrepreneur"),
    "freelance": ("freelance", "freelancing", "side hustle"),
    "teaching": ("teaching", "teacher", "tutor"),
    "health": ("nursing", "nurse", "healthcare", "clinic"),
    "writing": ("writing", "writer", "copywriting", "journalism"),
    "marketing": ("marketing", "social media"),
    "trades": ("electrician", "plumber", "mechanic", "vocational"),
    "education": ("university", "college", "degree", "scholarship", "course", "school"),
    "career": ("career", "job", "jobs", "profession", "employment", "workplace"),
}

TOPIC_IMPLIES: dict[str, tuple[str, ...]] = {
    "javascript": ("software",),
    "python": ("software",),
    "design": ("creative",),
    "accounting": ("numbers",),
    "freelance": ("business",),
    "marketing": ("business", "writing"),
    "teaching": ("education",),
    "health": ("care",),
}

CRISIS_PATTERN = re.compile(
    r"\b("
    r"suicid\w*|kill myself|end my life|take my (own )?life|"
    r"want to die|don'?t want to (live|be alive)|do not want to live|"
    r"no reason to live|self[-\s]?harm|hurt myself|cut myself|overdose|"
    r"being abused|beats me|hits me|sexual assault|\brape\b|"
    r"in immediate danger|this is an emergency|medical emergency"
    r")\b",
    re.IGNORECASE,
)

DISTRESS_PATTERN = re.compile(
    r"\b(depress(?:ed|ion)|panic attack|can'?t cope|cannot cope|breaking down|hopeless|i am not safe|i'm not safe)\b",
    re.IGNORECASE,
)

DIRECT_PATTERN = re.compile(
    r"\b("
    r"career|job|profession|employment|workplace|about work|looking for work|find work|"
    r"stud(?:y|ied|ying|ies)|university|college|degree|course|major|school|"
    r"business idea|start a business|freelance|side hustle|"
    r"what should i|what could i|what can i do|what next|which path|"
    r"change direction|switch career|leave my job|quit my|"
    r"my future|next step|don'?t know what|do not know what|reinvent|"
    r"not sure|unsure|purpose|direction"
    r")\b",
    re.IGNORECASE,
)

LEARNING_PATTERN = re.compile(
    r"\b(teach me|learn|learning|tutorial|show me how|how do i|how to)\b",
    re.IGNORECASE,
)

DECISION_FRAMING = re.compile(
    r"\b(should i|worth it|career|job|path|become|switch|direction)\b",
    re.IGNORECASE,
)

APPLICATION_PATTERN = re.compile(
    r"\b(cv|r[eé]sum[eé]|curriculum vitae|cover letter|interview|portfolio|linkedin)\b",
    re.IGNORECASE,
)

BUSINESS_BASICS_PATTERN = re.compile(
    r"\b(pricing|business basics|find customers|customer discovery|how do i sell)\b",
    re.IGNORECASE,
)

JOKE_PATTERN = re.compile(
    r"\b(tell me a joke|make me laugh|say something funny|joke about)\b",
    re.IGNORECASE,
)

WEATHER_PATTERN = re.compile(r"\b(weather|forecast|temperature)\b", re.IGNORECASE)

TRIVIA_PATTERN = re.compile(
    r"\b(capital of|who won|world cup|what time is it|what day is it|score of)\b",
    re.IGNORECASE,
)

GREETING_PATTERN = re.compile(
    r"^\s*(hi|hello|hey|thanks|thank you|ok|okay|good morning|good evening)\s*[!.]*\s*$",
    re.IGNORECASE,
)

INVOLVED_PATTERN = re.compile(
    r"\b("
    r"(?:write|draft|compose)\s+(?:me\s+)?(?:a|an|the|my)\s+(?:story|novel|poem|essay|chapter|song|script|fanfic)|"
    r"do my homework|solve this (?:equation|problem) for me|recipe for|game walkthrough|"
    r"write (?:a|the) code for"
    r")\b",
    re.IGNORECASE,
)

MATH_PATTERN = re.compile(
    r"^\s*(?:what(?:'s| is)\s+)?(-?\d{1,7})\s*(\+|plus|minus|-|times|x|\*|divided by|/)\s*(-?\d{1,7})\s*\??\s*$",
    re.IGNORECASE,
)

SAFE_RETURN_PATTERN = re.compile(
    r"\b(i'?m safe|i am safe|i want to talk about (?:work|career|study|school)|let'?s talk about)\b",
    re.IGNORECASE,
)

STABLE_FACTS: tuple[tuple[str, str], ...] = (
    ("capital of france", "Paris is the capital of France."),
    ("capital of ghana", "Accra is the capital of Ghana."),
    ("capital of nigeria", "Abuja is the capital of Nigeria."),
    ("capital of kenya", "Nairobi is the capital of Kenya."),
    (
        "capital of south africa",
        "South Africa has three capitals: Pretoria (administrative), Cape Town (legislative), and Bloemfontein (judicial).",
    ),
)


def classify_message(
    message: str,
    history: list[dict[str, str]] | None = None,
    *,
    pending_question: str | None = None,
    last_stage: str | None = None,
) -> Classification:
    """Classify one turn using the message and the earlier conversation."""
    text = " ".join((message or "").split())
    history = history or []
    history_text = "\n".join(item.get("content", "") for item in history if item.get("role") != "system")
    history_topics = _topics_in(history_text)
    message_topics = _topics_in(text)
    supportive = bool(DISTRESS_PATTERN.search(text))

    if _is_crisis(text) or _continues_safety(text, last_stage):
        return Classification(
            category="safety",
            task="distress",
            reason="The message needs care and support, not a scope redirect.",
            history_used=bool(history_text),
            supportive=True,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if supportive and not DIRECT_PATTERN.search(text):
        return Classification(
            category="safety",
            task="distress",
            reason="Distress comes before any career conversation.",
            history_used=False,
            supportive=True,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if JOKE_PATTERN.search(text):
        return _unrelated(
            "simple_fact",
            "A joke is outside this conversation, even if it mentions work.",
            history_topics,
            message_topics,
        )

    if WEATHER_PATTERN.search(text) and not _weather_is_a_decision(text):
        return _unrelated(
            "simple_fact",
            "Live weather is outside What Next?, unless it is part of a move or a kind of work.",
            history_topics,
            message_topics,
        )

    trivia_answer = _stable_answer(text)
    if trivia_answer is not None or TRIVIA_PATTERN.search(text):
        return _unrelated(
            "simple_fact",
            "This is a general fact, not a decision about what comes next.",
            history_topics,
            message_topics,
            simple_answer=trivia_answer,
        )

    math_answer = _math_answer(text)
    if math_answer is not None:
        return _unrelated(
            "simple_fact",
            "A quick calculation can be answered, then the conversation can return to a real decision.",
            history_topics,
            message_topics,
            simple_answer=math_answer,
        )

    if GREETING_PATTERN.match(text):
        return Classification(
            category="A",
            task="acknowledgement",
            reason="A greeting or thanks keeps the discovery conversation going.",
            history_used=bool(history_topics),
            supportive=False,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if LEARNING_PATTERN.search(text):
        if DECISION_FRAMING.search(text):
            return Classification(
                category="A",
                task="decision",
                reason="They are deciding whether a skill belongs on their path.",
                history_used=_skill_overlaps(message_topics, history_topics),
                supportive=supportive,
                history_topics=history_topics,
                message_topics=message_topics,
            )
        overlaps = _skill_overlaps(message_topics, history_topics)
        if overlaps:
            named = _overlap_names(message_topics, history_topics)
            reason = f"Learning this continues the {named} conversation already underway."
        else:
            reason = "Learning a skill is adjacent help, not a reason to refuse or to force a career lecture."
        return Classification(
            category="B",
            task="adjacent_help",
            reason=reason,
            history_used=overlaps,
            supportive=supportive,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if APPLICATION_PATTERN.search(text) or BUSINESS_BASICS_PATTERN.search(text):
        task_name = "application materials" if APPLICATION_PATTERN.search(text) else "business basics"
        if history_topics:
            named = ", ".join(history_topics[:2])
            reason = f"Help with {task_name} supports the {named} direction already being discussed."
            used = True
        else:
            reason = f"Help with {task_name} is in scope without turning it into a lecture."
            used = False
        return Classification(
            category="B",
            task="adjacent_help",
            reason=reason,
            history_used=used,
            supportive=supportive,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if INVOLVED_PATTERN.search(text) and not DIRECT_PATTERN.search(text):
        return _unrelated(
            "involved_unrelated",
            "This is a full unrelated task, so it stays outside What Next? even if the archive is long.",
            history_topics,
            message_topics,
        )

    if DIRECT_PATTERN.search(text) or message_topics:
        used = bool(history_topics and (message_topics or DIRECT_PATTERN.search(text)))
        return Classification(
            category="A",
            task="decision",
            reason="This is a life, learning, work, or direction decision.",
            history_used=used,
            supportive=supportive,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if pending_question:
        return Classification(
            category="A",
            task="reflection",
            reason="This answers the question already on the table.",
            history_used=bool(history_topics),
            supportive=supportive,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    if history_topics and _loose_overlap(text, history_text):
        named = ", ".join(history_topics[:2])
        return Classification(
            category="B",
            task="adjacent_help",
            reason=f"The wording connects to the earlier {named} conversation.",
            history_used=True,
            supportive=supportive,
            history_topics=history_topics,
            message_topics=message_topics,
        )

    return _unrelated(
        "involved_unrelated",
        "I can't see how this serves a life, learning, or work decision.",
        history_topics,
        message_topics,
    )


def guidance_note(classification: Classification) -> str:
    """Instructions passed to a hosted model so it follows the same policy."""
    if classification.category == "safety":
        return (
            "SAFETY POLICY: The latest message indicates distress, danger, or crisis. "
            "Respond with care. Encourage local emergency help or a trusted person if they might be in danger. "
            "You may point to https://www.iasp.info/suicidalthoughts/ as a directory of local resources and tell them to confirm it is current. "
            "Do not give a casual scope redirect, a career lecture, or a joke. "
            "Ask one gentle question about whether they are safe and whether they want to pause. "
            "Do not invent hotline numbers."
        )
    if classification.category == "A":
        tone = " Acknowledge the feeling with care before the practical question." if classification.supportive else ""
        return (
            "RELEVANCE A, directly relevant. Engage deeply. Use the conversation history. "
            "Gather context, explore possibilities, or examine trade-offs as appropriate. "
            f"Ask one useful question.{tone} "
            f"Why this classification: {classification.reason}"
        )
    if classification.category == "B":
        link = (
            " Tie the help to the earlier conversation without forcing a career lecture."
            if classification.history_used
            else " Help with the task itself. Do not pretend it continues a path they have not mentioned."
        )
        return (
            "RELEVANCE B, indirectly relevant. Assist with the skill, CV, interview, portfolio, or business basic. "
            f"Offer a few practical steps and name only real, verifiable resources.{link} "
            "Then ask one question. Do not invent scholarships, salaries, or job openings. "
            f"Why this classification: {classification.reason}"
        )
    if classification.task == "simple_fact":
        answer = (
            f" If you answer the fact, use only this verified line and nothing beyond it: {classification.simple_answer}"
            if classification.simple_answer
            else " Do not invent the fact. Say you don't have a live or reliable answer."
        )
        return (
            "RELEVANCE C, unrelated simple question. Answer in one or two sentences only if you can do so without inventing."
            f"{answer} Then gently invite a What Next? decision. Do not be rude or robotic. "
            f"Why this classification: {classification.reason}"
        )
    return (
        "RELEVANCE C, unrelated involved task. Do not do the task. Briefly and politely explain that What Next? "
        "helps with life, learning, and work decisions, and invite them to explore one. Do not be rude or robotic. "
        f"Why this classification: {classification.reason}"
    )


def _unrelated(
    task: str,
    reason: str,
    history_topics: tuple[str, ...],
    message_topics: tuple[str, ...],
    simple_answer: str | None = None,
) -> Classification:
    return Classification(
        category="C",
        task=task,
        reason=reason,
        history_used=False,
        supportive=False,
        history_topics=history_topics,
        message_topics=message_topics,
        simple_answer=simple_answer,
    )


def _is_crisis(text: str) -> bool:
    return bool(CRISIS_PATTERN.search(text))


def _continues_safety(text: str, last_stage: str | None) -> bool:
    if last_stage != "safety_support" or not text:
        return False
    if SAFE_RETURN_PATTERN.search(text) and not _is_crisis(text):
        return False
    if _is_crisis(text) or DISTRESS_PATTERN.search(text):
        return True
    return len(text) < 280 and bool(
        re.search(r"\b(still|scared|unsafe|not safe|help me|yes|i am|i'm)\b", text, re.IGNORECASE)
    )


def _weather_is_a_decision(text: str) -> bool:
    return bool(
        re.search(r"\b(i|my|me)\b", text, re.IGNORECASE)
        and re.search(r"\b(work|job|move|career|outdoor|commute)\b", text, re.IGNORECASE)
    )


def _topics_in(text: str) -> tuple[str, ...]:
    found: list[str] = []
    for name, terms in TOPIC_TERMS.items():
        if any(re.search(rf"\b{re.escape(term)}\b", text, re.IGNORECASE) for term in terms):
            found.append(name)
    return tuple(found)


def _expanded(topics: tuple[str, ...]) -> set[str]:
    expanded = set(topics)
    for topic in topics:
        expanded.update(TOPIC_IMPLIES.get(topic, ()))
    return expanded


def _skill_overlaps(message_topics: tuple[str, ...], history_topics: tuple[str, ...]) -> bool:
    if not message_topics or not history_topics:
        return False
    return bool(_expanded(message_topics) & _expanded(history_topics))


def _overlap_names(message_topics: tuple[str, ...], history_topics: tuple[str, ...]) -> str:
    shared = _expanded(message_topics) & _expanded(history_topics)
    preferred = [topic for topic in (*history_topics, *message_topics) if topic in shared]
    if not preferred:
        preferred = sorted(shared)
    return ", ".join(preferred[:2]) or "earlier"


def _loose_overlap(message: str, history_text: str) -> bool:
    message_words = _content_words(message)
    history_words = _content_words(history_text)
    if len(message_words) < 2:
        return False
    return len(message_words & history_words) >= 2


def _content_words(text: str) -> set[str]:
    stop = {
        "about", "after", "again", "also", "and", "are", "because", "been", "but", "can",
        "could", "for", "from", "have", "here", "into", "just", "like", "more", "not",
        "that", "the", "their", "them", "then", "there", "they", "this", "want", "what",
        "when", "with", "would", "you", "your",
    }
    return {word for word in re.findall(r"[a-z]{4,}", text.lower()) if word not in stop}


def _stable_answer(text: str) -> str | None:
    normalized = re.sub(r"[^a-z\s]", "", text.lower())
    normalized = " ".join(normalized.split())
    for key, answer in STABLE_FACTS:
        if key in normalized:
            return answer
    return None


def _math_answer(text: str) -> str | None:
    match = MATH_PATTERN.match(text)
    if match is None:
        return None
    left = int(match.group(1))
    right = int(match.group(3))
    operator = match.group(2).lower()
    if operator in {"plus", "+"}:
        value = left + right
        symbol = "+"
    elif operator in {"minus", "-"}:
        value = left - right
        symbol = "-"
    elif operator in {"times", "x", "*"}:
        value = left * right
        symbol = "×"
    else:
        if right == 0:
            return "Division by zero is undefined."
        value = left / right
        symbol = "÷"
        if isinstance(value, float) and value.is_integer():
            value = int(value)
    return f"{left} {symbol} {right} is {value}."
