from collections import Counter
import hashlib
import hmac
import json
from pathlib import Path
import random
import secrets

from flask import current_app
from itsdangerous import BadSignature, URLSafeTimedSerializer
from sqlalchemy.exc import IntegrityError

from app.api import APIError, string
from app.extensions import db
from app.models import QuizAttempt


PASS_MARK = 12
QUESTION_COUNT = 15
CHALLENGE_SECONDS = 60 * 60 * 2
BANK_PATH = Path(__file__).with_name("assessment_bank.txt")
ALIASES = {"Python Programming": "Python Basics", "Statistics": "Statistics and Inference",
           "Machine Learning": "Machine Learning Fundamentals"}


def parse_material(value):
    value = string(value, "Assessment material", 7500)
    concepts = [tuple(part.strip() for part in line.split("|")) for line in value.splitlines() if line.strip()]
    if (len(concepts) != 5 or any(len(row) != 3 or not all(row) for row in concepts)
            or any(len({row[i].casefold() for row in concepts}) != 5 for i in range(3))):
        raise APIError(400, "Use five distinct lines, each with a concept, definition, and application separated by |.")
    return concepts


def _load_bank():
    bank = {}
    for section in BANK_PATH.read_text(encoding="utf-8").strip().split("\n\n"):
        name, content = section.split("\n", 1)
        if name in bank:
            raise ValueError(f"Duplicate assessment topic: {name}")
        bank[name] = parse_material(content)
    return bank


BANK = _load_bank()


def material_for(topic):
    return topic.quiz_material or BANK.get(ALIASES.get(topic.name, topic.name))


def latest_review_focus(step_id):
    return db.session.scalar(
        db.select(QuizAttempt.review_focus)
        .where(QuizAttempt.pathway_topic_id == step_id)
        .order_by(QuizAttempt.attempted_at.desc(), QuizAttempt.challenge_id.desc())
        .limit(1)
    ) or []


def _require_material(topic):
    material = material_for(topic)
    if material is None:
        raise APIError(409, "An administrator needs to add assessment material for this topic.")
    return material


def _serializer():
    return URLSafeTimedSerializer(current_app.secret_key, salt="folio-pathway-assessment-v1")


def _version(material):
    return hashlib.sha256(json.dumps(material, separators=(",", ":")).encode()).hexdigest()


def build_questions(material, nonce):
    # The challenge contains a nonce. The private key keeps the option ordering unpredictable.
    key = current_app.secret_key.encode()
    rng = random.Random(hmac.digest(key, f"quiz-options-v1:{nonce}".encode(), "sha256"))
    terms, meanings, scenarios = zip(*material)
    questions = []

    def add(level, prompt, correct, distractors, concepts):
        options = [correct, *rng.sample(list(distractors), 3)]
        rng.shuffle(options)
        questions.append(({"number": len(questions) + 1, "level": level, "prompt": prompt,
                           "choices": options}, options.index(correct) + 1, concepts))

    order = list(range(5))
    rng.shuffle(order)
    for i in order:
        add("Easy", f"Which concept matches this description? {meanings[i]}", terms[i],
            (term for j, term in enumerate(terms) if i != j), (terms[i],))
    rng.shuffle(order)
    for i in order:
        add("Medium", f"Which situation is the best example of {terms[i]}?", scenarios[i],
            (scenario for j, scenario in enumerate(scenarios) if i != j), (terms[i],))
    rng.shuffle(order)
    for i in order:
        j = (i + 1) % 5
        correct = f"{terms[i]} first, then {terms[j]}"
        distractors = {f"{terms[j]} first, then {terms[i]}"}
        for k in range(5):
            if k not in {i, j}:
                distractors.update((f"{terms[i]} first, then {terms[k]}", f"{terms[k]} first, then {terms[j]}"))
        add("Tough", f"Identify the two concepts in order. First: {scenarios[i]} Then: {scenarios[j]}",
            correct, sorted(distractors), (terms[i], terms[j]))
    return questions


def create_challenge(step):
    material = _require_material(step.topic)
    nonce = secrets.token_hex(16)
    return {
        "challenge": _serializer().dumps([step.pathway_topic_id, nonce, _version(material)]),
        "passing_percent": 80,
        "questions": [question for question, _, _ in build_questions(material, nonce)],
    }


def grade_attempt(step, submission):
    challenge = submission.get("challenge")
    if not isinstance(challenge, str) or len(challenge) > 750:
        raise APIError(409, "Pass this topic’s quiz with at least 80% to complete the step.")
    try:
        step_id, nonce, version = _serializer().loads(challenge, max_age=CHALLENGE_SECONDS)
    except BadSignature:
        raise APIError(400, "This quiz has expired or is invalid. Open a fresh quiz.") from None
    if step_id != step.pathway_topic_id:
        raise APIError(400, "This quiz belongs to a different pathway step.")
    material = _require_material(step.topic)
    if version != _version(material):
        raise APIError(409, "The quiz was updated. Open a fresh quiz.")
    answers = submission.get("answers")
    if (not isinstance(answers, list) or len(answers) != QUESTION_COUNT
            or any(type(value) is not int or value not in range(1, 5) for value in answers)):
        raise APIError(400, "Choose one answer for each of the 15 questions.")
    questions = build_questions(material, nonce)
    missed = [concepts for answer, (_, key, concepts) in zip(answers, questions) if answer != key]
    correct = QUESTION_COUNT - len(missed)
    focus = None
    if correct < PASS_MARK:
        counts = Counter(concept for concepts in missed for concept in concepts)
        focus = sorted(counts, key=lambda concept: (-counts[concept], concept))[:3]
    db.session.add(QuizAttempt(challenge_id=nonce, pathway_topic_id=step.pathway_topic_id,
                               correct_answers=correct, review_focus=focus))
    try:
        db.session.flush()
    except IntegrityError as error:
        if getattr(error.orig, "args", (None,))[0] == 1062:
            raise APIError(409, "This quiz was already submitted. Open a fresh quiz.") from error
        raise
    return {"correct": correct, "total": QUESTION_COUNT, "percent": round(correct * 100 / QUESTION_COUNT, 1),
            "passed": correct >= PASS_MARK}
