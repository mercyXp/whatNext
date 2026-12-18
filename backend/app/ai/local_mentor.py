"""On-device mentor used when no hosted model is configured.

Responses follow the constitution directly: quote what the person said, label
hypotheses, refuse invented facts, and change shape for relevance categories
A, B, C, and safety.
"""

from __future__ import annotations

import re

from app.ai.classifier import Classification
from app.ai.providers.mentor import MentorReply

STAGES: tuple[tuple[str, str], ...] = (
    ("situation", "Where are you starting from right now — school, a job, looking for work, a business, caregiving, or a mix?"),
    ("interests", "Which parts of your days give you energy, and which parts drain you?"),
    ("strengths", "What do people already trust you with, even if it was never a formal job?"),
    ("constraints", "What should a realistic next step respect — time, money, location, family, or health?"),
    ("values", "When a direction is right for you, what must it protect or make possible?"),
    (
        "possibilities",
        "I can lay out a few possibilities from what you have shared. Shall we look at them, or is there something I still have wrong?",
    ),
)

OPTIONS_PATTERN = re.compile(
    r"\b(what(?:'s| is) possible|what should i do|what could i do|show me options|career options|which path|possibilities)\b",
    re.IGNORECASE,
)


def local_mentor_reply(
    history: list[dict[str, str]],
    classification: Classification,
    *,
    is_initial: bool = False,
    pending_question: str | None = None,
) -> MentorReply:
    if is_initial:
        return MentorReply(
            assistant_message=(
                "Welcome. This is a place to think about what could come next — work, study, a business you might test, "
                "or a change you are only considering. You can type or talk. I will go one step at a time, and you can correct me whenever I guess."
            ),
            conversation_stage="opening",
            next_question="What feels most alive, unsettled, or unfinished for you right now?",
            identified_insights=[],
            missing_information=["current situation", "interests", "strengths", "constraints"],
            ready_for_recommendations=False,
        )

    user_turns = [item.get("content", "") for item in history if item.get("role") == "user"]
    latest = user_turns[-1] if user_turns else ""
    quoted = _snippet(latest, 180)
    stage_index = min(max(len(user_turns) - 1, 0), len(STAGES) - 1)
    stage_name, stage_question = STAGES[stage_index]
    insights = [f"You said: {quoted}"] if quoted else []
    if classification.message_topics and classification.category == "A":
        topic = classification.message_topics[0]
        insights.append(f"Hypothesis, not a fact: {topic} may be part of what you want to explore.")
    missing = [name for name, _question in STAGES[:4] if name != stage_name][:3]
    asks_for_options = bool(OPTIONS_PATTERN.search(latest))
    ready = classification.category == "A" and (asks_for_options or len(user_turns) >= 4)

    if classification.category == "safety":
        return _safety_reply()
    if classification.category == "B":
        return _adjacent_reply(latest, classification, stage_question, insights, missing)
    if classification.category == "C":
        return _unrelated_reply(classification, pending_question or stage_question, insights, missing)
    if classification.supportive:
        acknowledgement = (
            f"That sounds heavy, and it is worth taking seriously. I am not a crisis service, and I will not rush you past the feeling. "
            f"Here is what I am treating as your words: \"{_spoken_quote(quoted)}\"."
        )
    elif classification.task == "acknowledgement":
        acknowledgement = "I'm here. We can stay with the question already open, or you can take it somewhere more specific."
        stage_question = pending_question or stage_question
    else:
        acknowledgement = (
            f"I hear you: \"{_spoken_quote(quoted)}\". I will treat that as something you said, not as a fixed label. "
            "Staying where you are is still a valid outcome if it fits."
        )
    if asks_for_options:
        acknowledgement += " I can show a few directions to investigate. They will be hypotheses, not offers or promises."
        stage_name = "possibilities"
        stage_question = STAGES[-1][1]
    return MentorReply(
        assistant_message=_fit(acknowledgement),
        conversation_stage=stage_name,
        next_question=stage_question,
        identified_insights=insights[:4],
        missing_information=missing,
        ready_for_recommendations=ready,
    )


def _safety_reply() -> MentorReply:
    return MentorReply(
        assistant_message=_fit(
            "I'm glad you said something. You deserve support from a person who can be with you, and I am not an emergency service. "
            "If you might hurt yourself or you are in danger, contact local emergency services or someone you trust and stay with them. "
            "The International Association for Suicide Prevention lists local help at https://www.iasp.info/suicidalthoughts/ — "
            "open the page for your country and confirm it is current. If you are in immediate danger, seek local emergency help first."
        ),
        conversation_stage="safety_support",
        next_question="Are you somewhere safe enough to pause, or is there someone you can contact right now?",
        identified_insights=["Distress was shared. This is not a career preference."],
        missing_information=[],
        ready_for_recommendations=False,
    )


def _adjacent_reply(
    latest: str,
    classification: Classification,
    stage_question: str,
    insights: list[str],
    missing: list[str],
) -> MentorReply:
    help_text = _practical_help(latest, classification)
    return MentorReply(
        assistant_message=_fit(help_text),
        conversation_stage="adjacent_help",
        next_question=_fit_question(
            "Do you want this kept as a practical step on a pathway, or should we return to the bigger decision? "
            f"If it helps, the question still open is: {stage_question}"
        ),
        identified_insights=insights[:4],
        missing_information=missing,
        ready_for_recommendations=False,
    )


def _unrelated_reply(
    classification: Classification,
    fallback_question: str,
    insights: list[str],
    missing: list[str],
) -> MentorReply:
    if classification.task == "simple_fact":
        if classification.simple_answer:
            body = f"{classification.simple_answer} I won't add anything around that fact."
        elif "weather" in classification.reason.lower():
            body = "I don't have a live weather feed, so I won't guess the forecast."
        else:
            body = "I don't have a reliable live answer for that, so I won't guess."
        body += (
            " If it connects to a move, a commute, outdoor work, or a course of study, tell me and we can treat it as part of the decision. "
            "Otherwise I am here for work, learning, and what you might do next."
        )
        question = "Is there a decision about work, study, or income underneath that, or shall we return to your pathway?"
    else:
        body = (
            "That task sits outside what I can do well here. What Next? helps you explore work, study, a business you might test, "
            "and the next practical step — not full essays, stories, or unrelated projects. "
            "If the task is really a portfolio piece, an application, or a way to test a path, say so and we can shape a small experiment."
        )
        question = "What decision about your next chapter is actually on your mind?"
    if fallback_question and classification.task == "simple_fact":
        question = _fit_question(question)
    return MentorReply(
        assistant_message=_fit(body),
        conversation_stage="gentle_redirect",
        next_question=_fit_question(question),
        identified_insights=insights[:3],
        missing_information=missing,
        ready_for_recommendations=False,
    )


def _practical_help(latest: str, classification: Classification) -> str:
    lowered = latest.lower()
    link = ""
    if classification.history_used and classification.history_topics:
        named = classification.history_topics[0]
        link = f"This sits beside the {named} conversation already underway. "
    elif classification.history_topics and "javascript" in lowered:
        link = "You had not been exploring software specifically, so this can stay a side experiment unless you want to compare it with your other directions. "

    if re.search(r"\bjavascript\b|\btypescript\b", lowered):
        return (
            f"{link}A practical way to start JavaScript, without a job promise: "
            "1) Read one MDN page on variables, functions, and the DOM (developer.mozilla.org). "
            "2) Do the opening lessons of freeCodeCamp's JavaScript curriculum and check the live outline, because it changes. "
            "3) Build one tiny page for a real task you have, and write down what you had to look up. "
            "None of that guarantees employment or a salary."
        )
    if re.search(r"\bpython\b", lowered):
        return (
            f"{link}To try Python without overcommitting: use the official tutorial at docs.python.org for syntax, "
            "then write one short script that solves a task you already do by hand. "
            "Confirm any course outline on the provider's own site. This does not by itself qualify you for a role."
        )
    if re.search(r"\b(cv|r[eé]sum[eé]|curriculum vitae|cover letter)\b", lowered):
        return (
            f"{link}For a CV, keep one page: the role or direction you want, proof you can do it, relevant experience, education, and how to contact you. "
            "Use verbs and examples you can defend in conversation. Ask one person who hires, or a teacher, to mark what is unclear. "
            "I will not invent employers, dates, or achievements."
        )
    if "interview" in lowered:
        return (
            f"{link}Interview practice that stays honest: pick one real or plausible role, prepare three stories from work you have actually done "
            "(situation, what you did, what changed), and rehearse them aloud in under two minutes. "
            "Also prepare one question about how the team works. I can't predict an employer's questions."
        )
    if "portfolio" in lowered:
        return (
            f"{link}A useful portfolio piece is small and specific: who it was for, the constraint, what you made, and what you would change. "
            "One finished example beats five unfinished drafts. Do not invent clients. If the work was personal, label it as a personal project."
        )
    if re.search(r"\b(pricing|customers|business basics|sell)\b", lowered):
        return (
            f"{link}Before spending money, write a one-paragraph offer, talk to five people who might need it, and record what they actually say. "
            "Price from their constraints and your time, then revise after those conversations. A logo can wait. "
            "I don't have live market prices for your area."
        )
    if re.search(r"\b(figma|ux|ui|design)\b", lowered):
        return (
            f"{link}To test design: choose one app or service you already use, note three points of friction, and sketch a clearer version on paper or in Figma. "
            "Figma's own help centre (help.figma.com) is the place to confirm how the tool works today. "
            "Show the sketch to one potential user and write down their reaction."
        )
    return (
        f"{link}We can treat \"{_snippet(latest, 80)}\" as a skill experiment: define one outcome a stranger could look at, "
        "practice it in short sessions this week, and use a source you can name and recheck rather than a claim I invent. "
        "Then decide whether the skill deserves a place on a pathway."
    )


def _spoken_quote(text: str) -> str:
    return text.rstrip(" .!?")


def _snippet(text: str, limit: int) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= limit:
        return cleaned
    cut = cleaned[:limit].rsplit(" ", 1)[0]
    return f"{cut}…"


def _fit(text: str) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= 1200:
        return cleaned
    return cleaned[:1190].rsplit(" ", 1)[0] + "…"


def _fit_question(text: str) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= 800:
        return cleaned
    return cleaned[:790].rsplit(" ", 1)[0] + "…"
