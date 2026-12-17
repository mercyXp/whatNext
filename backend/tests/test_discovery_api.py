import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.ai.providers.mentor import MentorProviderError, MentorReply
from app.database import Base, _engine_for_url, get_engine
from app.main import app


def mentor_reply(question: str, message: str = "Thank you for sharing that.") -> MentorReply:
    return MentorReply(
        assistant_message=message,
        conversation_stage="explore_situation",
        next_question=question,
        identified_insights=["They are exploring their next step."],
        missing_information=["strengths"],
        ready_for_recommendations=False,
    )


class DiscoveryApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.environment = patch.dict(os.environ)
        self.environment.start()
        self.directory = tempfile.TemporaryDirectory()
        database_url = f"sqlite:///{self.directory.name}/discovery-test.db"
        os.environ["DATABASE_URL"] = database_url
        _engine_for_url.cache_clear()
        Base.metadata.create_all(get_engine())
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()
        _engine_for_url.cache_clear()
        self.directory.cleanup()
        self.environment.stop()

    def _start_session(self, mocked_generate):
        mocked_generate.return_value = mentor_reply("What feels important to you right now?", "Welcome.")
        response = self.client.post("/api/v1/discovery/start")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_completed_cards_persist_and_duplicate_submissions_are_idempotent(self) -> None:
        with patch("app.main.generate_mentor_reply") as generate:
            started = self._start_session(generate)
            generate.return_value = mentor_reply("What would make that direction feel realistic?")
            payload = {
                "session_id": started["session_id"],
                "question_id": started["active_card"]["question_id"],
                "message": "I want to work in a creative field.",
            }
            headers = {"X-Session-Token": started["session_token"]}
            first_response = self.client.post(
                "/api/v1/discovery/message",
                json=payload,
                headers=headers,
            )
            duplicate_response = self.client.post(
                "/api/v1/discovery/message",
                json=payload,
                headers=headers,
            )

        self.assertEqual(first_response.status_code, 200, first_response.text)
        self.assertEqual(duplicate_response.status_code, 200, duplicate_response.text)
        first_result = first_response.json()
        duplicate_result = duplicate_response.json()
        self.assertEqual(first_result["completed_card"]["status"], "completed")
        self.assertEqual(first_result["completed_card"]["answer"], payload["message"])
        self.assertEqual(
            duplicate_result["active_card"]["question_id"],
            first_result["active_card"]["question_id"],
        )
        self.assertEqual(generate.call_count, 2)
        followup_history = generate.call_args_list[1].args[0]
        self.assertEqual(followup_history[-1], {"role": "user", "content": payload["message"]})
        self.assertEqual(
            followup_history[-2],
            {"role": "assistant", "content": started["active_card"]["question"]},
        )
        self.assertIn("Identified insights", followup_history[-3]["content"])

        restored = self.client.get(
            f"/api/v1/discovery/session/{started['session_id']}",
            headers={"X-Session-Token": started["session_token"]},
        )
        self.assertEqual(restored.status_code, 200, restored.text)
        self.assertEqual(len(restored.json()["completed_cards"]), 1)

    def test_failed_ai_reply_does_not_archive_or_complete_the_answer(self) -> None:
        with patch("app.main.generate_mentor_reply") as generate:
            started = self._start_session(generate)
            generate.side_effect = MentorProviderError("The AI Mentor could not prepare the next reflection.")
            response = self.client.post(
                "/api/v1/discovery/message",
                json={
                    "session_id": started["session_id"],
                    "question_id": started["active_card"]["question_id"],
                    "message": "I am still deciding.",
                },
                headers={"X-Session-Token": started["session_token"]},
            )

        self.assertEqual(response.status_code, 502)
        restored = self.client.get(
            f"/api/v1/discovery/session/{started['session_id']}",
            headers={"X-Session-Token": started["session_token"]},
        )
        self.assertEqual(restored.status_code, 200, restored.text)
        self.assertEqual(restored.json()["completed_cards"], [])
        self.assertEqual(restored.json()["active_card"]["question_id"], started["active_card"]["question_id"])

    def test_session_token_is_required_for_archive_access(self) -> None:
        with patch("app.main.generate_mentor_reply") as generate:
            started = self._start_session(generate)

        response = self.client.get(
            f"/api/v1/discovery/session/{started['session_id']}",
            headers={"X-Session-Token": "invalid-session-token"},
        )
        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
