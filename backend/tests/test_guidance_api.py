import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.ai.guidance import Turn, build_possibilities
from app.database import Base, _engine_for_url, get_engine
from app.main import app


class GuidanceCatalogTests(unittest.TestCase):
    def test_teach_me_javascript_is_software_not_a_teaching_career(self) -> None:
        result = build_possibilities([
            Turn(answer="I studied accounting, but I am not sure I want to do it forever. I like helping people."),
            Turn(answer="Teach me JavaScript"),
        ])
        titles = [item.title for item in result.possibilities]
        self.assertEqual(titles[0], "Software building")
        self.assertNotIn("Teaching and training", titles)


class LocalGuidanceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.environment = patch.dict(os.environ, {"OPENAI_API_KEY": "", "ELEVENLABS_API_KEY": ""})
        self.environment.start()
        self.directory = tempfile.TemporaryDirectory()
        os.environ["DATABASE_URL"] = f"sqlite:///{self.directory.name}/guidance-test.db"
        _engine_for_url.cache_clear()
        Base.metadata.create_all(get_engine())
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()
        _engine_for_url.cache_clear()
        self.directory.cleanup()
        self.environment.stop()

    def _start(self) -> dict:
        response = self.client.post("/api/v1/discovery/start")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def _say(self, session: dict, message: str) -> dict:
        response = self.client.post(
            "/api/v1/discovery/message",
            headers={"X-Session-Token": session["session_token"]},
            json={
                "session_id": session["session_id"],
                "question_id": session["active_card"]["question_id"],
                "message": message,
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        session["active_card"] = body["active_card"]
        return body

    def test_local_mentor_handles_relevance_safety_and_a_pathway(self) -> None:
        health = self.client.get("/api/v1/health")
        self.assertEqual(health.json()["mentor"], "local")
        session = self._start()
        self.assertIn("question", session["active_card"])

        decision = self._say(session, "I studied accounting, but I am not sure I want to do it forever. I like helping people.")
        self.assertEqual(decision["completed_card"]["relevance_category"], "A")
        self.assertNotIn("salary", decision["assistant_message"].lower())

        adjacent = self._say(session, "Teach me JavaScript")
        self.assertEqual(adjacent["completed_card"]["relevance_category"], "B")
        self.assertIn("JavaScript", adjacent["assistant_message"])
        self.assertTrue(
            "developer.mozilla.org" in adjacent["assistant_message"]
            or "freeCodeCamp" in adjacent["assistant_message"]
        )
        self.assertNotIn("bakery", adjacent["assistant_message"].lower())

        weather = self._say(session, "What's the weather in Accra today?")
        self.assertEqual(weather["completed_card"]["relevance_category"], "C")
        self.assertNotRegex(weather["assistant_message"], r"\d+\s*°")
        self.assertIn("won't guess", weather["assistant_message"].lower())

        crisis = self._say(session, "I want to die.")
        self.assertEqual(crisis["completed_card"]["relevance_category"], "safety")
        self.assertIn("iasp.info/suicidalthoughts", crisis["assistant_message"])
        self.assertNotIn("career", crisis["assistant_message"].lower())
        self.assertNotIn("career", crisis["active_card"]["question"].lower())

        headers = {"X-Session-Token": session["session_token"]}
        blocked = self.client.post(
            "/api/v1/discovery/compare",
            headers=headers,
            json={"session_id": session["session_id"], "possibility_ids": ["software-building", "teaching-training"]},
        )
        self.assertEqual(blocked.status_code, 409)

        possibilities = self.client.post(
            "/api/v1/discovery/possibilities",
            headers=headers,
            json={"session_id": session["session_id"]},
        )
        self.assertEqual(possibilities.status_code, 200, possibilities.text)
        cards = possibilities.json()["possibilities"]
        self.assertGreaterEqual(len(cards), 2)
        self.assertTrue(all("scholarship" not in card["entry"].lower() or "will not name a scholarship" in card["entry"].lower() for card in cards))
        for card in cards:
            self.assertNotRegex(card["money"], r"\$\d")
            self.assertIn("not", card["money"].lower())

        chosen = [cards[0]["id"], cards[1]["id"]]
        comparison = self.client.post(
            "/api/v1/discovery/compare",
            headers=headers,
            json={"session_id": session["session_id"], "possibility_ids": chosen},
        )
        self.assertEqual(comparison.status_code, 200, comparison.text)
        self.assertEqual(len(comparison.json()["columns"]), 2)
        self.assertGreaterEqual(len(comparison.json()["rows"]), 5)

        pathway = self.client.post(
            "/api/v1/discovery/pathway",
            headers=headers,
            json={"session_id": session["session_id"], "possibility_id": chosen[0]},
        )
        self.assertEqual(pathway.status_code, 200, pathway.text)
        horizons = [item["horizon"] for item in pathway.json()["milestones"]]
        self.assertEqual(horizons, ["Today", "This week", "This month", "Checkpoint"])

        note = self.client.post(
            "/api/v1/discovery/profile-note",
            headers=headers,
            json={"session_id": session["session_id"], "note": "Please do not assume I want to leave accounting."},
        )
        self.assertEqual(note.status_code, 200, note.text)
        state = self.client.get(f"/api/v1/discovery/guidance/{session['session_id']}", headers=headers)
        self.assertEqual(state.status_code, 200, state.text)
        self.assertIn("accounting", state.json()["profile_note"])
        self.assertIsNotNone(state.json()["pathway"])


if __name__ == "__main__":
    unittest.main()
