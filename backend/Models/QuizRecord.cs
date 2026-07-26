namespace backend.Models
{
    public class QuizRecord
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string SourceName { get; set; } = string.Empty;
        public int Score { get; set; }
        public int TotalQuestions { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
