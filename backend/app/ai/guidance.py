"""Grounded possibilities, comparisons, and pathways.

Directions come from a reviewed catalog. Nothing here is a vacancy, a scholarship,
or a salary. Where a fact would have to be current, the copy tells the person to verify it.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from pydantic import BaseModel, Field


class ResourceOut(BaseModel):
    name: str
    url: str
    note: str


class PossibilityOut(BaseModel):
    id: str
    title: str
    domain: str
    summary: str
    why_explore: str
    evidence: str
    entry: str
    skills: list[str]
    time_shape: str
    money: str
    risks: str
    fit_notes: str
    first_steps: list[str]
    project: str
    resources: list[ResourceOut]
    hypothesis: bool = True


class PossibilitiesResponse(BaseModel):
    disclaimer: str
    context_note: str
    possibilities: list[PossibilityOut]


class CompareRow(BaseModel):
    label: str
    cells: list[str]


class CompareResponse(BaseModel):
    title: str
    summary: str
    columns: list[str]
    rows: list[CompareRow]
    disclaimer: str


class PathwayMilestone(BaseModel):
    horizon: str
    title: str
    detail: str


class PathwayResponse(BaseModel):
    possibility_id: str
    title: str
    overview: str
    milestones: list[PathwayMilestone]
    skills: list[str]
    project: str
    resources: list[ResourceOut]
    checkpoint: str
    disclaimer: str


class Turn(BaseModel):
    answer: str = ""
    insights: list[str] = Field(default_factory=list)


DISCLAIMER = (
    "These are hypotheses grounded in what you shared. They are not job offers, admissions decisions, "
    "scholarships, or earnings promises. Requirements and pay change by country and over time — confirm them "
    "with institutions, employers, and official sources before you commit money or time."
)


@dataclass(frozen=True)
class Direction:
    id: str
    title: str
    domain: str
    tags: tuple[str, ...]
    summary: str
    why_explore: str
    entry: str
    skills: tuple[str, ...]
    time_shape: str
    money: str
    risks: str
    first_steps: tuple[str, ...]
    project: str
    resources: tuple[tuple[str, str, str], ...]


MONEY = (
    "Pay, fees, and profits vary widely by country, employer, and whether you are employed or independent. "
    "Compare current local listings or official fee schedules. I will not invent a salary."
)

CATALOG: tuple[Direction, ...] = (
    Direction(
        id="software-building",
        title="Software building",
        domain="Career",
        tags=("software",),
        summary="Design and build small software tools for problems people already have.",
        why_explore="It suits people who like making things, untangling problems, and learning by doing.",
        entry="People enter through projects, apprenticeships, junior roles, or further study. Titles and requirements differ by employer — read the actual posting and do not assume a degree rule.",
        skills=("problem framing", "one programming language", "reading documentation", "showing your work"),
        time_shape="A first experiment fits in a few evenings. A job search, if you want one later, takes longer and is not guaranteed.",
        money=MONEY,
        risks="Tutorials can feel like progress without producing something another person can use. The market for juniors changes and is not something I can quote.",
        first_steps=(
            "Pick one repeated task in your own week that a simple page or script could shorten.",
            "Learn only the language features that task needs, using the official docs.",
            "Ship a tiny version and ask one person to try it.",
        ),
        project="A small tool or page that solves a real task, with a short note on what you built and what you would change.",
        resources=(
            ("MDN JavaScript guide", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide", "Reference for the web platform. Confirm examples against the current page."),
            ("freeCodeCamp", "https://www.freecodecamp.org/learn/", "Free lessons. The curriculum outline changes, so follow the live site."),
            ("Python documentation", "https://docs.python.org/3/tutorial/", "The language's own tutorial, useful if you are not building in the browser."),
        ),
    ),
    Direction(
        id="ux-ui-design",
        title="UX and UI design",
        domain="Career",
        tags=("design", "creative"),
        summary="Improve how a product looks and how it feels to use, starting from real friction.",
        why_explore="It draws on observation, visual thinking, and care for how people get things done.",
        entry="Portfolios often matter more than a single certificate. Some teams ask for a degree or a bootcamp; that is their rule, not a universal one. Check the team you care about.",
        skills=("noticing friction", "sketching flows", "writing clear interface text", "asking a user what happened"),
        time_shape="One critique of an existing service can be done this week. A portfolio piece can take a few weekends.",
        money=MONEY,
        risks="Tools change. A polished mock that nobody tried is weaker evidence than a rough one someone used.",
        first_steps=(
            "Watch someone use an app or service you know and note three stuck points.",
            "Sketch a clearer flow on paper or in Figma.",
            "Show it to that person and write down what they did, not what you hoped.",
        ),
        project="One before-and-after case study of a flow you improved, labelled as a personal project unless a real client was involved.",
        resources=(
            ("Figma help centre", "https://help.figma.com/", "The product's own documentation. Confirm features there rather than from memory."),
            ("Nielsen Norman Group articles", "https://www.nngroup.com/articles/", "Public articles on usability. Read the original page before quoting a finding."),
        ),
    ),
    Direction(
        id="digital-marketing",
        title="Digital marketing and communication",
        domain="Career",
        tags=("marketing", "writing", "people"),
        summary="Help a real organisation explain itself and learn which messages people respond to.",
        why_explore="It fits people who like language, audiences, and practical experiments.",
        entry="Many people start by helping a campus group, a family business, or a community project. Employer requirements vary — read them.",
        skills=("plain writing", "understanding an audience", "reading simple results", "ethical claims"),
        time_shape="One message and a week of observation is enough to learn something. A role, if you want one, is a separate later step.",
        money=MONEY,
        risks="Vanity metrics and invented results will not hold up. Do not fabricate reach or testimonials.",
        first_steps=(
            "Choose one real organisation you can actually talk to.",
            "Write one message for one audience and say how you will know if it helped.",
            "Publish or send it, then record what happened without inflating it.",
        ),
        project="A one-page campaign note: audience, message, channel, result, and what you would change.",
        resources=(
            ("Google learning catalogue", "https://grow.google/", "Free lessons from Google. Which courses appear depends on your region, so confirm on the live site."),
        ),
    ),
    Direction(
        id="accounting-operations",
        title="Accounting and financial operations",
        domain="Career",
        tags=("numbers", "accounting"),
        summary="Help people and organisations keep clear, trustworthy records and understand their numbers.",
        why_explore="It can suit someone who likes accuracy, even if a previous accounting experience felt narrow.",
        entry="Bookkeeping, junior finance, and professional qualifications are different routes. Licensing is local. Check your country's professional body before you assume a title.",
        skills=("careful records", "spreadsheets", "explaining numbers in plain language", "confidentiality"),
        time_shape="You can test interest with a small set of practice books this month. A qualification is a longer commitment and not required to start learning.",
        money=MONEY,
        risks="A bad fit with a previous employer is not the same as a bad fit with the whole field. Do not treat one experience as the whole profession.",
        first_steps=(
            "Separate what you disliked about accounting from the parts that felt useful.",
            "Rebuild a simple personal or club budget and explain it to someone else.",
            "Read one current page from your national accounting body about student or technician routes.",
        ),
        project="A one-month record of income and costs for yourself or a small group, with a short explanation of what the numbers show.",
        resources=(
            ("IFAC student resources", "https://www.ifac.org/", "International federation. Use it to find your local member body, then verify routes on that body's site."),
        ),
    ),
    Direction(
        id="teaching-training",
        title="Teaching and training",
        domain="Career",
        tags=("teaching", "people", "education"),
        summary="Help other people learn a subject or a practical skill you can already explain.",
        why_explore="It fits people who are trusted to explain things, formally or not.",
        entry="School teaching usually requires local certification. Training, tutoring, and workshop facilitation often have different rules. Check the employer or education authority before you enrol in a programme.",
        skills=("explaining one idea clearly", "patience", "preparing a short lesson", "asking what the learner understood"),
        time_shape="One tutoring session or a short workshop can happen this month. A teaching qualification is a larger decision.",
        money=MONEY,
        risks="Liking a subject is not the same as liking the work of teaching. A paid classroom job may also need credentials you do not have yet.",
        first_steps=(
            "Choose one skill someone has already asked you about.",
            "Prepare a 20-minute lesson with one exercise.",
            "Teach it to one willing person and ask what was confusing.",
        ),
        project="A short lesson plan plus notes on what the learner actually understood.",
        resources=(
            ("UNESCO", "https://www.unesco.org/en", "Background on education systems. Local certification still has to be checked at home."),
        ),
    ),
    Direction(
        id="community-health-support",
        title="Community and care support",
        domain="Career",
        tags=("health", "people"),
        summary="Support people in community, care, or health-adjacent settings where reliability and empathy matter.",
        why_explore="It can fit people who are already the person others call when something is wrong.",
        entry="Clinical titles and many care roles require local training and registration. I will not name a licence you should assume. Check your health professions council or the employer's own requirements.",
        skills=("listening", "reliability", "clear notes", "knowing when to refer"),
        time_shape="Volunteering or a supervised support role can be a test. Clinical training is a much larger commitment.",
        money=MONEY,
        risks="Care work can be emotionally heavy and is sometimes poorly paid. Verify both the training path and the working conditions locally.",
        first_steps=(
            "List the kinds of help you already give, and which of them you want more of.",
            "Find one local organisation and read its volunteer or entry requirements on its own site or noticeboard.",
            "Have a conversation with someone who does the work before you pay for a course.",
        ),
        project="A one-page reflection after a supervised visit or volunteering shift: what you did, what you will not take on, and what to learn next.",
        resources=(
            ("World Health Organization careers and learning", "https://www.who.int/", "Global context only. Your right to practise is decided locally."),
        ),
    ),
    Direction(
        id="freelance-service",
        title="A freelance service from a skill you have",
        domain="Entrepreneurship",
        tags=("freelance", "business"),
        summary="Offer one specific service to a few people before you build a brand around it.",
        why_explore="It lets you test independent income without quitting the rest of your life.",
        entry="Registration, tax, and client contracts depend on your country. Check your revenue authority before you take payment. I will not invent a registration shortcut.",
        skills=("a clear offer", "a simple price", "delivering on time", "asking for feedback"),
        time_shape="The first five conversations can happen in two weeks. A stable income is not guaranteed and should not be assumed.",
        money=MONEY,
        risks="Feast-and-famine income, scope creep, and underpricing. Do not spend money on a logo before someone wants the service.",
        first_steps=(
            "Write a one-sentence offer: who it helps, and what they get.",
            "Talk to five people who might need it. Write down their words.",
            "Deliver one small paid or trial piece and record how long it really took.",
        ),
        project="A one-page offer plus notes from five conversations and one delivered piece of work.",
        resources=(
            ("Your national revenue authority", "https://www.oecd.org/tax/", "Use official tax pages for your country. The OECD link is only a reminder that rules are national."),
        ),
    ),
    Direction(
        id="small-business-test",
        title="A small business experiment",
        domain="Entrepreneurship",
        tags=("business",),
        summary="Test a problem and a willingness to pay before you invest in stock, premises, or a name.",
        why_explore="It is for someone with a specific problem they keep noticing, not for a generic desire to be an entrepreneur.",
        entry="Licences, food rules, trading permits, and tax are local. Read the official requirement for your activity before you sell.",
        skills=("talking to customers", "simple costing", "keeping promises", "stopping if the evidence is weak"),
        time_shape="A two-week test can be enough to learn. Opening a full shop is a later decision.",
        money=MONEY,
        risks="Falling in love with the idea before anyone pays. Cash-flow pressure if you buy stock early.",
        first_steps=(
            "Write the problem in one sentence, in a customer's words.",
            "Ask ten potential customers how they solve it today and what they have already tried to pay for.",
            "Offer a manual version of the service once, before you automate or stock it.",
        ),
        project="A short evidence note: problem, ten conversations, one trial, and a decision to continue, change, or stop.",
        resources=(),
    ),
    Direction(
        id="further-study",
        title="Further study or a short course",
        domain="Education",
        tags=("education",),
        summary="Use a course when you need a structure, a credential, or access you cannot get from a project alone.",
        why_explore="Study is a tool, not a personality. It makes sense when the next step has a real knowledge gap.",
        entry="Admissions rules, fees, and recognition are set by each institution. Read the current official page. I will not name a scholarship; search your school, government education portal, and the funder's own site, and confirm the deadline yourself.",
        skills=("choosing a gap you can name", "comparing two real programmes", "protecting time to study"),
        time_shape="Comparing two programmes can take a week. Enrolling is optional and should wait until the fit is clear.",
        money="Fees vary and can be significant. " + MONEY,
        risks="Collecting certificates that employers or clients do not recognise. Check recognition before you pay.",
        first_steps=(
            "Name the gap: what can you not do yet that this path needs?",
            "Find two real programmes and compare entry, time, cost, and what graduates are allowed to do.",
            "Only then decide whether a free project would teach you enough first.",
        ),
        project="A one-page comparison of two programmes, including the official URL you checked and the date you checked it.",
        resources=(
            ("UNESCO", "https://www.unesco.org/en", "Context for education systems. Your offer, fee, and deadline are on the institution's own site."),
        ),
    ),
    Direction(
        id="skilled-trade",
        title="A skilled trade",
        domain="Career",
        tags=("trades",),
        summary="Learn a hands-on trade through supervised practice, apprenticeship, or vocational training.",
        why_explore="It can suit people who like tangible work and visible results.",
        entry="Apprenticeships and licences are local. A trade you can practise in one place may be regulated differently in another. Check the training provider and the regulator, not a blog.",
        skills=("safe practice", "tools of that trade", "showing up consistently", "customer communication"),
        time_shape="A site visit or a conversation with a tradesperson can happen soon. Training itself may take years.",
        money=MONEY,
        risks="Assuming a short video is the same as being qualified. Safety and legality come before taking paid work.",
        first_steps=(
            "Name the trade you mean, rather than 'something practical'.",
            "Talk to one person who does it and ask how they trained and what the hard days are.",
            "Find the official local training or apprenticeship route and read the current entry rules.",
        ),
        project="Notes from one site conversation plus the official training page you checked, with the date.",
        resources=(),
    ),
    Direction(
        id="creative-practice",
        title="A creative practice you can show",
        domain="Personal development",
        tags=("creative", "writing", "design"),
        summary="Build a body of work in writing, media, or making, and only later decide whether it becomes income.",
        why_explore="Creative work can be a path, a portfolio, or a way to stay well. Those are different decisions.",
        entry="Income from creative work is uneven. Grants and commissions have their own deadlines on the funder's site. I will not invent one.",
        skills=("finishing work", "a point of view", "sharing it with one real audience", "separating practice from income"),
        time_shape="Finish one small piece this month. Do not wait for a perfect plan.",
        money=MONEY,
        risks="Never finishing, or assuming passion should replace a way to pay rent. Both can be true: keep the practice, and be honest about money.",
        first_steps=(
            "Define one piece small enough to finish: a story, a set of photos, a short film, or a design.",
            "Finish it and show it to three people who will be specific.",
            "Decide afterwards whether this is leisure, a portfolio, or something you want to price.",
        ),
        project="One finished piece and three pieces of feedback, stored where you can find them.",
        resources=(),
    ),
    Direction(
        id="personal-foundations",
        title="Personal foundations for the next step",
        domain="Personal development",
        tags=("learning",),
        summary="Strengthen the conditions around a decision: time, confidence to try, and a clearer picture of what you already know.",
        why_explore="When the direction is still fuzzy, a smaller experiment beats a forced identity.",
        entry="No application is required. This is not a diagnosis and not a substitute for healthcare or counselling.",
        skills=("noticing energy", "keeping a small promise to yourself", "asking for one conversation"),
        time_shape="One week is enough to learn something. It is not a personality overhaul.",
        money="This path is designed to cost nothing but time.",
        risks="Using reflection to avoid a decision forever. Set a date to choose a next experiment.",
        first_steps=(
            "For seven days, note one task that gave you energy and one that drained you.",
            "Ask one trusted person what they already rely on you for.",
            "Pick one possibility from this list to test, even lightly.",
        ),
        project="A one-week energy note and one conversation, written in your own words.",
        resources=(),
    ),
)

TAG_KEYWORDS: dict[str, tuple[str, ...]] = {
    "software": ("software", "developer", "programming", "coding", "javascript", "python", "computer", "app"),
    "design": ("design", "ux", "ui", "figma", "visual", "draw"),
    "creative": ("creative", "art", "music", "film", "photo", "story"),
    "numbers": ("numbers", "finance", "excel", "budget", "maths", "math"),
    "accounting": ("account", "accounting", "bookkeep", "audit"),
    "people": ("people", "help", "community", "listen", "customer", "team", "care"),
    "teaching": ("teaching", "teacher", "tutor", "training others"),
    "health": ("health", "nurse", "nursing", "clinic", "patient"),
    "business": ("business", "sell", "shop", "startup", "entrepreneur", "hustle"),
    "freelance": ("freelance", "freelancing", "gig", "clients"),
    "writing": ("write", "writing", "content", "journal"),
    "marketing": ("marketing", "brand", "audience", "social media"),
    "trades": ("trade", "electrician", "plumb", "mechanic", "hands-on", "vocational", "repair"),
    "education": ("university", "college", "degree", "course", "study", "school"),
    "learning": ("learn", "learning", "skill", "grow"),
}


def build_possibilities(turns: list[Turn], profile_note: str = "") -> PossibilitiesResponse:
    corpus = _corpus(turns, profile_note)
    notes = _constraint_notes(corpus)
    weights = _weights(corpus)
    ranked = sorted(
        (( _score(direction, weights, notes), direction) for direction in CATALOG),
        key=lambda item: (-item[0], item[1].id),
    )
    top = [direction for score, direction in ranked if score > 0][:3]
    thin = len(corpus.split()) < 25 or not top
    if len(top) < 3:
        for direction in CATALOG:
            if direction not in top and direction.id in {"personal-foundations", "freelance-service", "further-study"}:
                top.append(direction)
            if len(top) == 3:
                break
    if len(top) < 3:
        for direction in CATALOG:
            if direction not in top:
                top.append(direction)
            if len(top) == 3:
                break
    possibilities = [_possibility(direction, corpus, notes, weights) for direction in top[:3]]
    if thin:
        context = "The picture is still early, so these are broad starting points rather than a close match. Correct anything that does not fit."
    else:
        context = "Ordered from the themes in your own words. A lower item is not a rejection of you, and staying with what you already do can still be right."
    if notes:
        context = f"{context} {' '.join(notes)}"
    return PossibilitiesResponse(disclaimer=DISCLAIMER, context_note=context, possibilities=possibilities)


def build_comparison(selected: list[PossibilityOut]) -> CompareResponse:
    columns = [item.title for item in selected]
    rows = [
        CompareRow(label="Domain", cells=[item.domain for item in selected]),
        CompareRow(label="Why look at it", cells=[item.why_explore for item in selected]),
        CompareRow(label="Grounded in", cells=[item.evidence for item in selected]),
        CompareRow(label="Entry, in general", cells=[item.entry for item in selected]),
        CompareRow(label="Skills to build", cells=[", ".join(item.skills) for item in selected]),
        CompareRow(label="Time", cells=[item.time_shape for item in selected]),
        CompareRow(label="Money", cells=[item.money for item in selected]),
        CompareRow(label="Risks", cells=[item.risks for item in selected]),
        CompareRow(label="Fit with your circumstances", cells=[item.fit_notes for item in selected]),
        CompareRow(label="First experiment", cells=[item.first_steps[0] for item in selected]),
    ]
    summary = (
        f"Comparing {' and '.join(columns)}. Neither option is a command. "
        "Use the row that matters most in your actual week — time, money, or proof you would enjoy the work."
    )
    return CompareResponse(
        title="What makes sense for you",
        summary=summary,
        columns=columns,
        rows=rows,
        disclaimer=DISCLAIMER,
    )


def build_pathway(possibility: PossibilityOut) -> PathwayResponse:
    steps = possibility.first_steps or ["Take the smallest version of the first experiment."]
    milestones = [
        PathwayMilestone(horizon="Today", title="Start smaller than you think", detail=steps[0]),
        PathwayMilestone(
            horizon="This week",
            title="Do the next concrete action",
            detail=steps[1] if len(steps) > 1 else "Repeat the first step once and note what changed.",
        ),
        PathwayMilestone(horizon="This month", title="Make something you can show", detail=possibility.project),
        PathwayMilestone(
            horizon="Checkpoint",
            title="Decide with evidence",
            detail=(
                "Continue only if the work felt meaningful and your constraints still fit. "
                "Pausing or staying on your current path is a valid result. This experiment is not a verdict on you."
            ),
        ),
    ]
    overview = (
        f"A realistic pathway for investigating {possibility.title}. {possibility.evidence} "
        "The steps are reversible. They are not an instruction to quit what you already do."
    )
    return PathwayResponse(
        possibility_id=possibility.id,
        title=possibility.title,
        overview=overview,
        milestones=milestones,
        skills=possibility.skills,
        project=possibility.project,
        resources=possibility.resources,
        checkpoint=milestones[-1].detail,
        disclaimer=DISCLAIMER,
    )


def _possibility(direction: Direction, corpus: str, notes: list[str], weights: dict[str, int]) -> PossibilityOut:
    evidence = _evidence(direction, corpus)
    fit = "Compatibility is a judgement from your words, not a test score."
    if notes:
        fit = f"{fit} {' '.join(notes)}"
    matched = [tag for tag in direction.tags if weights.get(tag, 0) > 0]
    why = direction.why_explore
    if matched:
        why = f"{why} Themes that raised it: {', '.join(matched)}."
    return PossibilityOut(
        id=direction.id,
        title=direction.title,
        domain=direction.domain,
        summary=direction.summary,
        why_explore=why,
        evidence=evidence,
        entry=direction.entry,
        skills=list(direction.skills),
        time_shape=direction.time_shape,
        money=direction.money,
        risks=direction.risks,
        fit_notes=fit,
        first_steps=list(direction.first_steps),
        project=direction.project,
        resources=[ResourceOut(name=name, url=url, note=note) for name, url, note in direction.resources],
        hypothesis=not evidence.startswith("You said"),
    )


def _evidence(direction: Direction, corpus: str) -> str:
    lowered = corpus.lower()
    for tag in direction.tags:
        for keyword in TAG_KEYWORDS.get(tag, ()): 
            if re.search(rf"\b{re.escape(keyword)}\b", lowered):
                sentence = _sentence_with(corpus, keyword)
                if sentence:
                    return f"You said: \"{_snippet(sentence, 180)}\""
    return "You have not said this directly. Treat it as a hypothesis, and discard it if it does not fit."


def _sentence_with(corpus: str, keyword: str) -> str:
    parts = re.split(r"(?<=[.!?])\s+|\n+", corpus)
    pattern = re.compile(rf"\b{re.escape(keyword)}\b", re.IGNORECASE)
    for part in parts:
        if pattern.search(part):
            return " ".join(part.split())
    return ""


def _corpus(turns: list[Turn], profile_note: str) -> str:
    chunks: list[str] = []
    for turn in turns:
        if turn.answer:
            chunks.append(turn.answer)
        chunks.extend(turn.insights)
    if profile_note.strip():
        chunks.append(profile_note.strip())
    return "\n".join(chunks)


def _weights(corpus: str) -> dict[str, int]:
    lowered = re.sub(r"\bteach me\b", " ", corpus.lower())
    weights: dict[str, int] = {}
    for tag, keywords in TAG_KEYWORDS.items():
        weights[tag] = 0
        for keyword in keywords:
            if re.search(rf"\b{re.escape(keyword)}\b", lowered):
                weights[tag] += 3 if keyword in {"javascript", "typescript", "python", "coding", "programming", "software"} else 1
    return weights


def _score(direction: Direction, weights: dict[str, int], notes: list[str]) -> float:
    score = float(sum(weights.get(tag, 0) for tag in direction.tags))
    note_text = " ".join(notes).lower()
    if "money" in note_text and direction.id == "further-study":
        score -= 1
    if "limited time" in note_text and direction.id == "further-study":
        score -= 0.5
    if "money" in note_text and direction.id in {"freelance-service", "personal-foundations"}:
        score += 0.25
    return score


def _constraint_notes(corpus: str) -> list[str]:
    notes: list[str] = []
    if re.search(r"\b(no money|can'?t afford|cannot afford|tight budget|limited funds|broke|fees)\b", corpus, re.IGNORECASE):
        notes.append("You mentioned money is tight, so paid programmes should wait until you have checked real fees.")
    if re.search(r"\b(no time|limited time|very busy|caregiv|children|full-time|full time)\b", corpus, re.IGNORECASE):
        notes.append("You mentioned limited time, so the first step is deliberately small.")
    if re.search(r"\b(rural|village|no internet|unreliable internet)\b", corpus, re.IGNORECASE):
        notes.append("You mentioned location or connectivity limits. Prefer local people and offline practice, and verify what exists near you.")
    return notes


def _snippet(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0] + "…"
