export type DiscoveryMessage = {
  role: "mentor" | "user";
  text: string;
};

export type DiscoveryResponse = {
  assistant_message: string;
  conversation_stage: string;
  next_question: string;
  identified_insights: string[];
  missing_information: string[];
  ready_for_recommendations: boolean;
};
