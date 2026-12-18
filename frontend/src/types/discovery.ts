export type DiscoveryCard = {
  id: string;
  question_id: string;
  sequence_number: number;
  question: string;
  lead_in: string;
  answer: string | null;
  mentor_response: string | null;
  conversation_stage: string | null;
  identified_insights: string[];
  missing_information: string[];
  ready_for_recommendations: boolean;
  relevance_category: "A" | "B" | "C" | "safety" | null;
  relevance_reason: string | null;
  status: "active" | "completed";
  created_at: string;
  completed_at: string | null;
};

export type DiscoverySession = {
  session_id: string;
  active_card: DiscoveryCard;
  completed_cards: DiscoveryCard[];
};

export type DiscoveryStart = DiscoverySession & {
  session_token: string;
  expires_at: string;
};

export type DiscoveryMessageResponse = {
  completed_card: DiscoveryCard;
  active_card: DiscoveryCard;
  assistant_message: string;
  conversation_stage: string;
  identified_insights: string[];
  missing_information: string[];
  ready_for_recommendations: boolean;
};
