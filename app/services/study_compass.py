from app.extensions import db
from app.models import Book, Borrow, book_topic
from app.services.quiz_service import latest_review_focus, material_for


def _resources(topic_id, user_id, verified):
    on_loan = db.select(Borrow.borrow_id).where(
        Borrow.book_id == Book.book_id, Borrow.user_id == user_id, Borrow.status == "issued",
    ).exists().label("on_loan")
    statement = (
        db.select(Book.book_id, Book.title, Book.author, Book.available_copies, on_loan)
        .join(book_topic, book_topic.c.book_id == Book.book_id)
        .where(book_topic.c.topic_id == topic_id, Book.is_archived.is_(False))
        .where(on_loan | (Book.available_copies > 0))
        .order_by(on_loan.desc(), book_topic.c.is_featured.desc(), Book.available_copies.desc(), Book.title, Book.book_id)
        .limit(2)
    )
    if verified:
        statement = statement.where(Book.source_url.is_not(None), Book.isbn.is_not(None))
    return [{
        "book_id": row.book_id, "title": row.title, "author": row.author,
        "available_copies": row.available_copies, "source": "loan" if row.on_loan else "shelf",
    } for row in db.session.execute(statement)]


def build_compass(pathway, step):
    focus = latest_review_focus(step.pathway_topic_id)
    current_concepts = {term for term, _, _ in material_for(step.topic) or ()}
    return {
        "topic": step.topic.name,
        "pathway_id": pathway.pathway_id,
        "quiz_available": bool(current_concepts),
        "review_focus": [term for term in focus if term in current_concepts],
        "resources": _resources(step.topic_id, pathway.user_id, pathway.course_id is not None),
    }
