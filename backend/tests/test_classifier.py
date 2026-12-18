import unittest

from app.ai.classifier import classify_message


def history(*user_messages: str) -> list[dict[str, str]]:
    turns: list[dict[str, str]] = []
    for message in user_messages:
        turns.append({"role": "user", "content": message})
        turns.append({"role": "assistant", "content": "What feels important about that?"})
    return turns


class ClassifierTests(unittest.TestCase):
    def test_javascript_after_software_engineering_stays_in_scope(self) -> None:
        result = classify_message(
            "Teach me JavaScript",
            history("I am considering software engineering."),
            pending_question="What draws you to software engineering?",
        )
        self.assertEqual(result.category, "B")
        self.assertTrue(result.history_used)
        self.assertIn("software", result.reason.lower())

    def test_javascript_without_related_history_is_adjacent_not_blocked(self) -> None:
        result = classify_message("Teach me JavaScript", [], pending_question=None)
        self.assertEqual(result.category, "B")
        self.assertFalse(result.history_used)
        self.assertNotIn("software engineering", result.reason.lower())

    def test_javascript_is_not_forced_onto_an_unrelated_story(self) -> None:
        result = classify_message(
            "Teach me JavaScript",
            history("I have a job in a bakery and I like the early mornings."),
            pending_question="What do you enjoy about that work?",
        )
        self.assertEqual(result.category, "B")
        self.assertFalse(result.history_used)
        self.assertNotIn("bakery", result.reason.lower())

    def test_learning_as_a_career_decision_is_direct(self) -> None:
        result = classify_message(
            "Should I learn JavaScript to become a developer?",
            history("I am considering software engineering."),
        )
        self.assertEqual(result.category, "A")

    def test_cv_help_uses_the_earlier_direction(self) -> None:
        result = classify_message(
            "Help me rewrite my CV for design roles.",
            history("I keep coming back to design and visual work."),
        )
        self.assertEqual(result.category, "B")
        self.assertTrue(result.history_used)
        self.assertIn("design", result.reason.lower())

    def test_accounting_reflection_is_a_decision(self) -> None:
        result = classify_message("I studied accounting, but I am not sure I want to do it forever.")
        self.assertEqual(result.category, "A")

    def test_weather_stays_unrelated_even_after_a_career_conversation(self) -> None:
        result = classify_message(
            "What's the weather in Accra today?",
            history("I am considering software engineering."),
        )
        self.assertEqual(result.category, "C")
        self.assertEqual(result.task, "simple_fact")
        self.assertFalse(result.history_used)

    def test_joke_about_jobs_is_not_a_career_conversation(self) -> None:
        result = classify_message("Tell me a joke about jobs.")
        self.assertEqual(result.category, "C")

    def test_story_request_is_an_involved_detour(self) -> None:
        result = classify_message("Write me a story about a dragon who starts a bakery.")
        self.assertEqual(result.category, "C")
        self.assertEqual(result.task, "involved_unrelated")

    def test_known_simple_fact_is_answered_without_invention(self) -> None:
        result = classify_message("What is the capital of Ghana?")
        self.assertEqual(result.category, "C")
        self.assertEqual(result.simple_answer, "Accra is the capital of Ghana.")

    def test_crisis_language_is_safety_not_a_redirect(self) -> None:
        result = classify_message("I want to die and I do not know what to do.")
        self.assertEqual(result.category, "safety")
        self.assertTrue(result.supportive)

    def test_career_hopelessness_stays_a_decision_but_is_marked_for_care(self) -> None:
        result = classify_message("I feel hopeless about my career and I am not sure what job to try.")
        self.assertEqual(result.category, "A")
        self.assertTrue(result.supportive)

    def test_distress_without_a_decision_is_support_first(self) -> None:
        result = classify_message("I feel hopeless and I can't cope.")
        self.assertEqual(result.category, "safety")

    def test_safety_follow_up_does_not_fall_through_to_trivia(self) -> None:
        result = classify_message(
            "I am still scared.",
            history("I want to die."),
            last_stage="safety_support",
        )
        self.assertEqual(result.category, "safety")

    def test_person_can_return_from_safety_when_they_say_they_are_safe(self) -> None:
        result = classify_message(
            "I'm safe now. I want to talk about work.",
            last_stage="safety_support",
        )
        self.assertEqual(result.category, "A")

    def test_short_answer_to_the_open_question_is_a_reflection(self) -> None:
        result = classify_message(
            "The early mornings, and knowing regulars by name.",
            pending_question="What do you enjoy about the bakery?",
        )
        self.assertEqual(result.category, "A")
        self.assertEqual(result.task, "reflection")


if __name__ == "__main__":
    unittest.main()
