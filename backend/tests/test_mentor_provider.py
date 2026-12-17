import json
import os
import unittest
from unittest.mock import Mock, patch

from app.ai.providers.mentor import (
    MentorNotConfiguredError,
    generate_mentor_reply,
)


class MentorProviderTests(unittest.TestCase):
    def test_openai_reply_uses_conversation_context_and_parses_structured_output(self) -> None:
        body = {
            "assistant_message": "That sounds meaningful to you.",
            "conversation_stage": "explore_motivation",
            "next_question": "What part of that work draws you in?",
            "identified_insights": ["Creative work matters to them."],
            "missing_information": ["Relevant experience"],
            "ready_for_recommendations": False,
        }
        response = Mock()
        response.json.return_value = {
            "choices": [{"message": {"content": json.dumps(body)}}],
        }
        history = [
            {"role": "assistant", "content": "What feels important?"},
            {"role": "user", "content": "Creative work."},
        ]
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key", "OPENAI_CHAT_MODEL": "test-model"}):
            with patch("app.ai.providers.mentor.httpx.post", return_value=response) as post:
                reply = generate_mentor_reply(history)

        payload = post.call_args.kwargs["json"]
        self.assertEqual(payload["model"], "test-model")
        self.assertEqual(payload["messages"][-2:], history)
        self.assertEqual(reply.next_question, body["next_question"])

    def test_provider_reports_missing_key_instead_of_falling_back(self) -> None:
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}):
            with self.assertRaises(MentorNotConfiguredError):
                generate_mentor_reply([], is_initial=True)


if __name__ == "__main__":
    unittest.main()
