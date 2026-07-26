using backend.Data;
using backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class QuizController : ControllerBase
    {
        private readonly IOpenAiService _openAiService;
        private readonly IPdfTextExtractorService _pdfExtractor;
        private readonly AppDbContext _context;
        private readonly ILogger<QuizController> _logger;

        public QuizController(
            IOpenAiService openAiService,
            IPdfTextExtractorService pdfExtractor,
            AppDbContext context,
            ILogger<QuizController> logger)
        {
            _openAiService = openAiService;
            _pdfExtractor = pdfExtractor;
            _context = context;
            _logger = logger;
        }

        public class GenerateQuizFromTextDto
        {
            public string? Text { get; set; }
            public int QuestionCount { get; set; } = 5;
            public string Difficulty { get; set; } = "Medium";
            public List<string> QuestionTypes { get; set; } = new() { "MCQ" };
            public string Language { get; set; } = "English";
        }

        public class GenerateQuizFromDocumentDto
        {
            public int DocumentId { get; set; }
            public int QuestionCount { get; set; } = 5;
            public string Difficulty { get; set; } = "Medium";
            public List<string> QuestionTypes { get; set; } = new() { "MCQ" };
            public string Language { get; set; } = "English";
        }

        public class SaveQuizResultDto
        {
            public int Score { get; set; }
            public int TotalQuestions { get; set; }
            public string? SourceName { get; set; }
        }

        /// <summary>
        /// Generate a quiz from raw text (no auth required)
        /// </summary>
        [HttpPost("generate/text")]
        public async Task<IActionResult> GenerateFromText([FromBody] GenerateQuizFromTextDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Text))
                return BadRequest(new { message = "Text cannot be empty." });

            try
            {
                var questions = await _openAiService.GenerateQuizAsync(
                    dto.Text ?? "", 
                    dto.QuestionCount, 
                    dto.Difficulty ?? "Medium", 
                    dto.QuestionTypes ?? new List<string> { "MCQ" }, 
                    dto.Language ?? "English"
                );
                return Ok(new { questions });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Quiz generation error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to generate quiz. Please try again." });
            }
        }

        /// <summary>
        /// Generate a quiz from an uploaded document (auth required)
        /// </summary>
        [HttpPost("generate/document")]
        [Authorize]
        public async Task<IActionResult> GenerateFromDocument([FromBody] GenerateQuizFromDocumentDto dto)
        {
            try
            {
                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(userIdClaim, out int userId))
                     return Unauthorized(new { message = "Invalid user token" });

                var document = await _context.Documents
                    .FirstOrDefaultAsync(d => d.Id == dto.DocumentId && d.UserId == userId);

                if (document == null)
                    return NotFound(new { message = "Document not found." });

                if (!System.IO.File.Exists(document.FilePath))
                    return NotFound(new { message = "Document file not found on server." });

                string text;
                var extension = Path.GetExtension(document.FilePath).ToLowerInvariant();

                if (extension == ".pdf")
                    text = await _pdfExtractor.ExtractTextAsync(document.FilePath);
                else
                    text = await System.IO.File.ReadAllTextAsync(document.FilePath);

                if (string.IsNullOrWhiteSpace(text))
                    return BadRequest(new { message = "Document appears to be empty or unreadable." });

                var questions = await _openAiService.GenerateQuizAsync(
                    text, 
                    dto.QuestionCount, 
                    dto.Difficulty ?? "Medium", 
                    dto.QuestionTypes ?? new List<string> { "MCQ" }, 
                    dto.Language ?? "English"
                );
                return Ok(new { questions, documentName = document.FileName });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Quiz from document error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to generate quiz from document. Please try again." });
            }
        }

        [HttpPost("save-result")]
        [Authorize]
        public async Task<IActionResult> SaveResult([FromBody] SaveQuizResultDto dto)
        {
            var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (!int.TryParse(userIdClaim, out int userId))
                return Unauthorized(new { message = "Invalid user token" });

            var record = new backend.Models.QuizRecord
            {
                UserId = userId,
                SourceName = string.IsNullOrWhiteSpace(dto.SourceName) ? "AI Quiz" : dto.SourceName,
                Score = dto.Score,
                TotalQuestions = dto.TotalQuestions
            };
            
            _context.QuizRecords.Add(record);
            await _context.SaveChangesAsync();
            return Ok(new { message = "Score saved" });
        }

        [HttpGet("history")]
        [Authorize]
        public async Task<IActionResult> GetHistory()
        {
            var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (!int.TryParse(userIdClaim, out int userId))
                return Unauthorized(new { message = "Invalid user token" });

            var history = await _context.QuizRecords
                .Where(q => q.UserId == userId)
                .OrderByDescending(q => q.CreatedAt)
                .ToListAsync();

            return Ok(history);
        }
    }
}
