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
    [Authorize]
    public class ChatController : ControllerBase
    {
        private readonly IOpenAiService _openAiService;
        private readonly IPdfTextExtractorService _pdfExtractor;
        private readonly AppDbContext _context;
        private readonly ILogger<ChatController> _logger;

        public ChatController(
            IOpenAiService openAiService,
            IPdfTextExtractorService pdfExtractor,
            AppDbContext context,
            ILogger<ChatController> logger)
        {
            _openAiService = openAiService;
            _pdfExtractor = pdfExtractor;
            _context = context;
            _logger = logger;
        }

        public class ChatRequestDto
        {
            public int DocumentId { get; set; }
            public string Question { get; set; } = string.Empty;
        }

        [HttpPost("ask")]
        public async Task<IActionResult> AskQuestion([FromBody] ChatRequestDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Question))
                return BadRequest(new { message = "Question cannot be empty." });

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

                var answer = await _openAiService.AnswerQuestionAsync(text, dto.Question);
                
                return Ok(new { answer, documentName = document.FileName });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Document chat error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to answer question. Please try again." });
            }
        }
    }
}
