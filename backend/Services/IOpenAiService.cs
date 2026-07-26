namespace backend.Services
{
    public class QuizQuestion
    {
        public string Question { get; set; } = string.Empty;
        public List<string> Options { get; set; } = new();
        public int CorrectIndex { get; set; }
        public string Explanation { get; set; } = string.Empty;
    }

    public class Flashcard
    {
        public string Front { get; set; } = string.Empty;
        public string Back { get; set; } = string.Empty;
    }

    public interface IOpenAiService
    {
        Task<string> SummarizeTextAsync(string text);
        Task<List<QuizQuestion>> GenerateQuizAsync(string text, int questionCount, string difficulty, List<string> questionTypes, string language);
        Task<string> SummarizeImageAsync(string base64Image, string mimeType, string? userHint = null);
        Task<string> TranscribeAndSummarizeVideoAsync(Stream audioStream, string fileName);
        Task<string> AnswerQuestionAsync(string text, string question);
        Task<List<Flashcard>> GenerateFlashcardsAsync(string text);
        Task<string> GenerateNotesAsync(string text);
    }
}
