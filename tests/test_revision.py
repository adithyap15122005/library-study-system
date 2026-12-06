from app.extensions import db
from app.models import RevisionRecall, Topic
from conftest import quiz_submission


def test_revision_uses_the_quiz_focus_and_preserves_the_unlock_rule(app, demo, sign_in, change):
    student, other = sign_in(), sign_in("other")
    values = {"name": "Exam prep", "target_goal": "Recall the material", "topic_ids": [demo["basics"], demo["stats"]]}
    pathway = change(student, "POST", "/api/pathways", values).get_json()["pathway"]
    first, second = [step["pathway_topic_id"] for step in pathway["steps"]]
    base = f"/api/pathway-topics/{first}"
    revision = f"{base}/revision"
    assert other.get(revision).status_code == 403
    assert student.get(f"/api/pathway-topics/{second}/revision").status_code == 409
    assert len(student.get(revision).get_json()["cards"]) == 5

    failed = change(student, "POST", f"{base}/complete", quiz_submission(student, first, correct=7))
    assert failed.status_code == 200 and not failed.get_json()["grade"]["passed"]
    data = student.get(revision).get_json()
    assert data["overview"] == "Python functions, lists and control flow."
    assert data["worked_example"]["result"] == "12 and 15 meet the threshold, so the count is 2."
    assert len(data["worked_example"]["steps"]) == 2
    focus = {card["title"] for card in data["cards"] if card["quiz_focus"]}
    assert focus == set(student.get(f"{base}/compass").get_json()["review_focus"])
    assert focus and data["quiz_available"]
    assert all(set(card) == {"key", "title", "explanation", "application", "rating", "quiz_focus"} for card in data["cards"])

    key = data["cards"][0]["key"]
    assert other.put(f"{revision}/{key}", json={"rating": "known"}).status_code == 403
    assert change(other, "PUT", f"{revision}/{key}", {"rating": "known"}).status_code == 403
    assert change(student, "PUT", f"{revision}/invalid", {"rating": "known"}).status_code == 404
    assert change(student, "PUT", f"{revision}/{key}", {"rating": "mastered"}).status_code == 400
    for rating in ("again", "known"):
        assert change(student, "PUT", f"{revision}/{key}", {"rating": rating}).get_json()["rating"] == rating
        assert student.get(revision).get_json()["cards"][0]["rating"] == rating
    with app.app_context():
        assert db.session.query(RevisionRecall).count() == 1

    alternate = change(other, "POST", "/api/pathways", values).get_json()["pathway"]["steps"][0]["pathway_topic_id"]
    assert other.get(f"/api/pathway-topics/{alternate}/revision").get_json()["cards"][0]["rating"] == "new"
    assert student.get(f"/api/pathway-topics/{second}/revision").status_code == 409
    passed = change(student, "POST", f"{base}/complete", quiz_submission(student, first))
    assert passed.status_code == 200
    completed = student.get(revision).get_json()
    assert not completed["quiz_available"] and completed["cards"][0]["rating"] == "known"
    assert student.get(f"/api/pathway-topics/{second}/revision").status_code == 200


def test_revision_falls_back_to_notes_for_topics_without_material(app, demo, sign_in, change):
    with app.app_context():
        topic = Topic(name="Custom revision topic", subject="Study skills", description="Course notes",
                      difficulty_level="Beginner")
        db.session.add(topic)
        db.session.flush()
        topic_id = topic.topic_id
        db.session.commit()
    student = sign_in()
    created = change(student, "POST", "/api/pathways", {
        "name": "Review my notes", "target_goal": "Prepare for class", "topic_ids": [topic_id],
    })
    step_id = created.get_json()["pathway"]["steps"][0]["pathway_topic_id"]
    data = student.get(f"/api/pathway-topics/{step_id}/revision").get_json()
    assert not data["topic_cards"] and not data["quiz_available"]
    assert data["overview"] == "Course notes" and data["worked_example"] is None
    assert [card["title"] for card in data["cards"]] == ["Explain a key idea", "Rework an example", "Compare two ideas"]
