import hashlib
import json

from sqlalchemy.dialects.mysql import insert

from app.api import APIError
from app.extensions import db
from app.models import RevisionRecall, utcnow
from app.services.quiz_service import ALIASES, latest_review_focus, material_for


NOTE_PROMPTS = (
    ("Explain a key idea", "Choose a term from your notes and define it from memory.",
     "Check your definition against the original. Add one important detail you missed."),
    ("Rework an example", "Solve an example from class with the worked answer covered.",
     "Compare your steps with the original and redo the first step where they differ."),
    ("Compare two ideas", "Pick two related terms from the topic and explain the difference.",
     "Check your notes and write one case where only one of the terms applies."),
)

WORKED_EXAMPLES = {
    "Python Basics": {
        "task": "The scores are [12, 8, 15]. Replace 8 with 10, then count the scores of 12 or higher.",
        "steps": [
            "Assign 10 to scores[1]. Python starts list indexes at 0, so the list becomes [12, 10, 15].",
            "Start a count at 0. Loop through the list and add 1 when the condition score >= 12 is true.",
        ],
        "result": "12 and 15 meet the threshold, so the count is 2.",
    },
    "Linear Algebra": {
        "task": "Multiply the matrix with rows (2, 1) and (1, 3) by the column vector (4, 2).",
        "steps": [
            "Check the dimensions. A 2 by 2 matrix times a 2 by 1 vector gives a 2 by 1 vector.",
            "Take each row's dot product with the vector. The results are 2 × 4 + 1 × 2 = 10 and 1 × 4 + 3 × 2 = 10.",
        ],
        "result": "The product is the column vector (10, 10).",
    },
    "Statistics and Inference": {
        "task": "Find the mean and median for the sample [3, 5, 7], then see what happens when 7 is replaced by 28.",
        "steps": [
            "Initially, the mean is 15 / 3 = 5 and the middle observation is 5.",
            "After replacing 7 with 28, the mean is 36 / 3 = 12. The middle observation is still 5.",
        ],
        "result": "The larger value shifts the mean from 5 to 12. The median remains 5.",
    },
    "Machine Learning Fundamentals": {
        "task": "A classifier gets 18 of 20 training examples correct and 6 of 10 held-out test examples correct.",
        "steps": [
            "Divide correct predictions by examples. Training accuracy is 90%. Test accuracy is 60%.",
            "Compute the 30-point gap. Use a validation set when trying changes and reserve the test set for final evaluation.",
        ],
        "result": "The gap suggests poor generalization. It could indicate overfitting, but a small test set also makes the estimate noisy.",
    },
}


def _card_content(step):
    material = material_for(step.topic)
    return [{
        "key": hashlib.sha256(json.dumps(row, ensure_ascii=False).encode("utf-8")).hexdigest(),
        "title": row[0], "explanation": row[1], "application": row[2],
    } for row in material or NOTE_PROMPTS], bool(material)


def revision_data(pathway, step):
    cards, topic_cards = _card_content(step)
    ratings = dict(db.session.execute(
        db.select(RevisionRecall.card_key, RevisionRecall.rating)
        .where(RevisionRecall.user_id == pathway.user_id, RevisionRecall.topic_id == step.topic_id,
               RevisionRecall.card_key.in_([card["key"] for card in cards]))
    ).all())
    focus = set(latest_review_focus(step.pathway_topic_id))
    for card in cards:
        card["rating"] = ratings.get(card["key"], "new")
        card["quiz_focus"] = topic_cards and card["title"] in focus
    return {
        "topic": step.topic.name, "pathway_id": pathway.pathway_id, "cards": cards,
        "topic_cards": topic_cards, "quiz_available": topic_cards and not step.is_completed,
        "overview": step.topic.description,
        "worked_example": WORKED_EXAMPLES.get(ALIASES.get(step.topic.name, step.topic.name))
        if topic_cards and not step.topic.quiz_material else None,
    }


def rate_card(user_id, step, card_key, rating):
    if rating not in ("again", "known"):
        raise APIError(400, "Choose Review again or Got it.")
    cards, _ = _card_content(step)
    if not any(card["key"] == card_key for card in cards):
        raise APIError(404, "This revision card is no longer available. Reopen the revision session.")
    statement = insert(RevisionRecall).values(
        user_id=user_id, topic_id=step.topic_id, card_key=card_key, rating=rating, reviewed_at=utcnow(),
    )
    db.session.execute(statement.on_duplicate_key_update(
        rating=statement.inserted.rating, reviewed_at=statement.inserted.reviewed_at,
    ))
    return {"key": card_key, "rating": rating}
