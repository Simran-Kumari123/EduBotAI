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
    public class AiController : ControllerBase
    {
        private readonly IOpenAiService _openAiService;
        private readonly IPdfTextExtractorService _pdfExtractor;
        private readonly AppDbContext _context;
        private readonly ILogger<AiController> _logger;

        public AiController(
            IOpenAiService openAiService,
            IPdfTextExtractorService pdfExtractor,
            AppDbContext context,
            ILogger<AiController> logger)
        {
            _openAiService = openAiService;
            _pdfExtractor = pdfExtractor;
            _context = context;
            _logger = logger;
        }

        public class SummarizeTextDto
        {
            public string? Text { get; set; }
        }

        public class SummarizeDocumentDto
        {
            public int DocumentId { get; set; }
        }

        /// <summary>
        /// Summarize raw text (auth required to save history)
        /// </summary>
        [HttpPost("summarize/text")]
        [Authorize]
        public async Task<IActionResult> SummarizeText([FromBody] SummarizeTextDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Text))
            {
                return BadRequest(new { message = "Text cannot be empty." });
            }

            try
            {
                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(userIdClaim, out int userId))
                {
                    return Unauthorized(new { message = "Invalid user token" });
                }

                var summary = await _openAiService.SummarizeTextAsync(dto.Text);
                
                var record = new backend.Models.SummaryRecord
                {
                    UserId = userId,
                    SourceName = "Pasted Text",
                    Content = summary,
                    WordCount = summary.Split(new char[] { ' ', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries).Length
                };
                _context.SummaryRecords.Add(record);
                await _context.SaveChangesAsync();

                return Ok(new { summary });
            }
            catch (Exception ex)
            {
                _logger.LogError($"AI summarization error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to generate summary. Please try again." });
            }
        }

        /// <summary>
        /// Summarize a user's uploaded document (auth required)
        /// </summary>
        [HttpPost("summarize/document")]
        [Authorize]
        public async Task<IActionResult> SummarizeDocument([FromBody] SummarizeDocumentDto dto)
        {
            try
            {
                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(userIdClaim, out int userId))
                {
                    return Unauthorized(new { message = "Invalid user token" });
                }

                var document = await _context.Documents
                    .FirstOrDefaultAsync(d => d.Id == dto.DocumentId && d.UserId == userId);

                if (document == null)
                {
                    return NotFound(new { message = "Document not found." });
                }

                if (!System.IO.File.Exists(document.FilePath))
                {
                    return NotFound(new { message = "Document file not found on server." });
                }

                // Read document content
                string text;
                var extension = Path.GetExtension(document.FilePath).ToLowerInvariant();

                if (extension == ".pdf")
                {
                    text = await _pdfExtractor.ExtractTextAsync(document.FilePath);
                }
                else
                {
                    text = await System.IO.File.ReadAllTextAsync(document.FilePath);
                }

                if (string.IsNullOrWhiteSpace(text))
                {
                    return BadRequest(new { message = "Document appears to be empty or unreadable." });
                }

                var summary = await _openAiService.SummarizeTextAsync(text);
                
                var record = new backend.Models.SummaryRecord
                {
                    UserId = userId,
                    SourceName = document.FileName,
                    Content = summary,
                    WordCount = summary.Split(new char[] { ' ', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries).Length
                };
                _context.SummaryRecords.Add(record);
                await _context.SaveChangesAsync();

                return Ok(new { summary, documentName = document.FileName });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Document summarization error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to summarize document. Please try again." });
            }
        }

        /// <summary>
        /// Generate flashcards from a document (auth required)
        /// </summary>
        [HttpPost("flashcards/document")]
        [Authorize]
        public async Task<IActionResult> GenerateFlashcards([FromBody] SummarizeDocumentDto dto)
        {
            try
            {
                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(userIdClaim, out int userId))
                {
                    return Unauthorized(new { message = "Invalid user token" });
                }

                var document = await _context.Documents
                    .FirstOrDefaultAsync(d => d.Id == dto.DocumentId && d.UserId == userId);

                if (document == null)
                {
                    return NotFound(new { message = "Document not found." });
                }

                if (!System.IO.File.Exists(document.FilePath))
                {
                    return NotFound(new { message = "Document file not found on server." });
                }

                string text;
                var extension = Path.GetExtension(document.FilePath).ToLowerInvariant();

                if (extension == ".pdf")
                {
                    text = await _pdfExtractor.ExtractTextAsync(document.FilePath);
                }
                else
                {
                    text = await System.IO.File.ReadAllTextAsync(document.FilePath);
                }

                if (string.IsNullOrWhiteSpace(text))
                {
                    return BadRequest(new { message = "Document appears to be empty or unreadable." });
                }

                var flashcards = await _openAiService.GenerateFlashcardsAsync(text);
                return Ok(new { flashcards, documentName = document.FileName });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Flashcard generation error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to generate flashcards. Please try again." });
            }
        }

        /// <summary>
        /// Generate study notes from a document (auth required)
        /// </summary>
        [HttpPost("notes/document")]
        [Authorize]
        public async Task<IActionResult> GenerateNotes([FromBody] SummarizeDocumentDto dto)
        {
            try
            {
                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(userIdClaim, out int userId))
                {
                    return Unauthorized(new { message = "Invalid user token" });
                }

                var document = await _context.Documents
                    .FirstOrDefaultAsync(d => d.Id == dto.DocumentId && d.UserId == userId);

                if (document == null)
                {
                    return NotFound(new { message = "Document not found." });
                }

                if (!System.IO.File.Exists(document.FilePath))
                {
                    return NotFound(new { message = "Document file not found on server." });
                }

                string text;
                var extension = Path.GetExtension(document.FilePath).ToLowerInvariant();

                if (extension == ".pdf")
                {
                    text = await _pdfExtractor.ExtractTextAsync(document.FilePath);
                }
                else
                {
                    text = await System.IO.File.ReadAllTextAsync(document.FilePath);
                }

                if (string.IsNullOrWhiteSpace(text))
                {
                    return BadRequest(new { message = "Document appears to be empty or unreadable." });
                }

                var notes = await _openAiService.GenerateNotesAsync(text);
                return Ok(new { notes, documentName = document.FileName });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Notes generation error: {ex.Message}");
                return StatusCode(500, new { message = "Failed to generate study notes. Please try again." });
            }
        }
    }
}
