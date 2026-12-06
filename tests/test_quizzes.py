from collections import Counter

from app.extensions import db
from app.models import Book, ProgressLedger, QuizAttempt, Topic, book_topic
from app.services.quiz_service import BANK
from conftest import quiz_submission
from scripts.curricula import CURRICULA
from scripts.demo_catalog import TOPICS


def test_every_seeded_topic_has_question_material():
    aliases = {key: name for key, name, *_ in TOPICS}
    expected = set(aliases.values())
    for _, _, _, modules in CURRICULA:
        for _, topics in modules:
            expected.update(aliases.get(topic, topic) for topic in topics.split("; "))
    assert set(BANK) == expected
    assert all(len(concepts) == 5 for concepts in BANK.values())


def test_quiz_gate_at_eighty_percent(app, demo, sign_in, change):
    client = sign_in()
    result = change(client, "POST", "/api/pathways", {
        "name": "Assessment progression", "target_goal": "Pass the knowledge checks",
        "topic_ids": [demo["basics"], demo["stats"]],
    }).get_json()["pathway"]
    step, next_step = (row["pathway_topic_id"] for row in result["steps"])
    base = f"/api/pathway-topics/{step}"
    next_quiz = f"/api/pathway-topics/{next_step}/quiz"
    assert client.get(next_quiz).status_code == 409
    assert sign_in("other").get(f"{base}/quiz").status_code == 403
    assert change(client, "POST", f"{base}/complete").status_code == 409
    public_quiz = client.get(f"{base}/quiz").get_json()
    assert Counter(item["level"] for item in public_quiz["questions"]) == {"Easy": 5, "Medium": 5, "Tough": 5}
    assert all(set(item) == {"number", "level", "prompt", "choices"} and len(set(item["choices"])) == 4
               for item in public_quiz["questions"])

    wrong = quiz_submission(client, step, correct=11)
    invalid = {**wrong, "challenge": "invalid"}
    assert change(client, "POST", f"{base}/complete", invalid).status_code == 400
    failed = change(client, "POST", f"{base}/complete", wrong).get_json()
    assert failed["grade"] == {"correct": 11, "total": 15, "percent": 73.3, "passed": False}
    assert failed["pathway"]["completed_steps"] == 0
    assert client.get(next_quiz).status_code == 409
    assert change(client, "POST", f"{base}/complete", wrong).status_code == 409
    with app.app_context():
        assert db.session.query(ProgressLedger).count() == 0
        assert db.session.query(QuizAttempt).count() == 1

    passed = change(client, "POST", f"{base}/complete", quiz_submission(client, step, correct=12)).get_json()
    assert passed["grade"] == {"correct": 12, "total": 15, "percent": 80, "passed": True}
    assert passed["pathway"]["completed_steps"] == 1
    assert client.get(next_quiz).status_code == 200
    assert client.get(f"/api/pathways/{result['pathway_id']}/ledger").get_json()["verification"]["valid"]
    with app.app_context():
        assert sorted(db.session.scalars(db.select(QuizAttempt.correct_answers))) == [11, 12]
        assert db.session.query(ProgressLedger).count() == 1


def test_saved_recommendation_replaced_after_stock_change(app, demo, sign_in, change):
    client = sign_in()
    with app.app_context():
        topic = db.session.get(Topic, demo["basics"])
        alternative = Book(title="Python Language Practice", author="Example Author",
                           description="Python exercises and functions practice", topics=[topic],
                           total_copies=2, available_copies=2)
        db.session.add(alternative)
        db.session.commit()
        alternative_id = alternative.book_id
    body = {"topic_id": demo["basics"], "limit": 1}
    first = change(client, "POST", "/api/recommendations/generate", body).get_json()["recommendations"][0]
    original_id = first["book_id"]
    expected_id = alternative_id if original_id != alternative_id else demo["python"]
    change(client, "POST", "/api/borrows", {"book_id": original_id})
    if original_id == alternative_id:
        change(sign_in("other"), "POST", "/api/borrows", {"book_id": original_id})
    result = client.get(f"/api/recommendations/me?topic_id={demo['basics']}").get_json()
    assert result["in_stock_replacements"] == 1
    assert result["recommendations"][0]["book_id"] == expected_id
    assert result["recommendations"][0]["book"]["available_copies"] > 0
    detail = client.get(f"/api/books/{original_id}").get_json()
    assert detail["related_books"][0]["book_id"] == expected_id


def test_study_compass_combines_quiz_focus_loans_and_current_stock(app, demo, sign_in, change):
    student, other = sign_in(), sign_in("other")
    pathway = change(student, "POST", "/api/pathways", {
        "name": "Study Compass", "target_goal": "Practise the topic",
        "topic_ids": [demo["basics"], demo["stats"]],
    }).get_json()["pathway"]
    first, second = [step["pathway_topic_id"] for step in pathway["steps"]]
    base = f"/api/pathway-topics/{first}"
    assert other.get(f"{base}/compass").status_code == 403
    assert student.get(f"/api/pathway-topics/{second}/compass").status_code == 409

    with app.app_context():
        db.session.execute(book_topic.update().where(book_topic.c.book_id == demo["python"]).values(is_featured=True))
        alternate = Book(title="Alternate Python Guide", author="Test Author", description="Practice",
                         total_copies=1, available_copies=1, topics=[db.session.get(Topic, demo["basics"])])
        db.session.add(alternate)
        db.session.flush()
        alternate_id = alternate.book_id
        db.session.commit()

    initial = student.get(f"{base}/compass").get_json()
    assert initial["review_focus"] == []
    assert [book["book_id"] for book in initial["resources"]] == [demo["python"], alternate_id]
    failed = change(student, "POST", f"{base}/complete", quiz_submission(student, first, correct=3))
    assert failed.status_code == 200
    plan = student.get(f"{base}/compass").get_json()
    assert 1 <= len(plan["review_focus"]) <= 3
    assert set(plan["review_focus"]) <= {term for term, _, _ in BANK["Python Basics"]}
    assert "questions" not in plan

    assert change(other, "POST", "/api/borrows", {"book_id": demo["python"]}).status_code == 201
    after_checkout = student.get(f"{base}/compass").get_json()
    assert [book["book_id"] for book in after_checkout["resources"]] == [alternate_id]
    assert after_checkout["review_focus"] == plan["review_focus"]
    assert change(student, "POST", "/api/borrows", {"book_id": alternate_id}).status_code == 201
    on_loan = student.get(f"{base}/compass").get_json()["resources"]
    assert [(book["book_id"], book["available_copies"], book["source"]) for book in on_loan] == [
        (alternate_id, 0, "loan"),
    ]
    assert change(student, "POST", f"{base}/complete", quiz_submission(student, first)).status_code == 200
    assert student.get(f"/api/pathway-topics/{second}/compass").get_json()["resources"] == []
