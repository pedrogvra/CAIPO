export interface Flashcard {
  id: string;
  pergunta: string;
  resposta: string;
  materia: string;
  created_at: string;
  updated_at: string;
}

export interface FlashcardInput {
  pergunta: string;
  resposta: string;
  materia: string;
}
