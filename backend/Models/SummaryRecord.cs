namespace backend.Models
{
    public class SummaryRecord
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string SourceName { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
        public int WordCount { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
