using backend.Services;
using backend.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class MediaController : ControllerBase
    {
        private readonly IOpenAiService _openAiService;
        private readonly AppDbContext _context;
        private readonly ILogger<MediaController> _logger;

        // 10 MB limit for images, 25 MB for video (Groq Whisper limit)
        private const long MaxImageSize = 10 * 1024 * 1024;
        private const long MaxVideoSize = 25 * 1024 * 1024;

        private static readonly string[] AllowedImageTypes = { ".jpg", ".jpeg", ".png", ".gif", ".webp" };
        // MP4 is a video container — Groq Whisper requires audio. Accept audio formats only.
        private static readonly string[] AllowedAudioTypes = { ".mp3", ".wav", ".m4a", ".ogg", ".webm", ".mpeg", ".flac" };
        private static readonly string[] VideoOnlyTypes  = { ".mp4", ".mkv", ".avi", ".mov" };

        public MediaController(IOpenAiService openAiService, AppDbContext context, ILogger<MediaController> logger)
        {
            _openAiService = openAiService;
            _context = context;
            _logger = logger;
        }

        /// <summary>
        /// Summarize an uploaded image using AI Vision
        /// </summary>
        [HttpPost("summarize-image")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        public async Task<IActionResult> SummarizeImage([FromForm] IFormFile file, [FromForm] string? hint = null)
        {
            if (file == null || file.Length == 0)
                return BadRequest(new { message = "Please upload an image file." });

            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (!AllowedImageTypes.Contains(ext))
                return BadRequest(new { message = $"Unsupported image format. Allowed: {string.Join(", ", AllowedImageTypes)}" });

            if (file.Length > MaxImageSize)
                return BadRequest(new { message = "Image too large. Maximum size is 10MB." });

            try
            {
                // Convert to base64
                using var ms = new MemoryStream();
                await file.CopyToAsync(ms);
                var base64 = Convert.ToBase64String(ms.ToArray());

                var mimeType = ext switch
                {
                    ".jpg" or ".jpeg" => "image/jpeg",
                    ".png" => "image/png",
                    ".gif" => "image/gif",
                    ".webp" => "image/webp",
                    _ => "image/jpeg"
                };

                var summary = await _openAiService.SummarizeImageAsync(base64, mimeType, hint);

                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (int.TryParse(userIdClaim, out int userId))
                {
                    _context.SummaryRecords.Add(new backend.Models.SummaryRecord
                    {
                        UserId = userId,
                        SourceName = file.FileName,
                        Content = summary,
                        WordCount = summary.Split(new char[] { ' ', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries).Length
                    });
                    await _context.SaveChangesAsync();
                }

                return Ok(new { summary, fileName = file.FileName });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Image summarization error: {ex.Message}");
                return StatusCode(500, new { message = ex.Message.Contains("Vision API") ? ex.Message : "Failed to analyze image. Please try again." });
            }
        }

        /// <summary>
        /// Transcribe and summarize an uploaded audio/video file using Whisper + AI
        /// </summary>
        [HttpPost("summarize-video")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = 26_214_400)] // 25MB
        public async Task<IActionResult> SummarizeVideo([FromForm] IFormFile file)
        {
            if (file == null || file.Length == 0)
                return BadRequest(new { message = "Please upload an audio file." });

            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();

            // Video-only containers are not supported by Whisper — tell the user clearly
            if (VideoOnlyTypes.Contains(ext))
                return BadRequest(new
                {
                    message = $"{ext.ToUpper()} is a video-only format. Whisper only transcribes audio. " +
                              "Please extract the audio first (e.g. using VLC: Media → Convert → Audio MP3), " +
                              "then upload the .mp3 file."
                });

            if (!AllowedAudioTypes.Contains(ext))
                return BadRequest(new { message = $"Unsupported format. Supported audio: {string.Join(", ", AllowedAudioTypes)}" });

            if (file.Length > MaxVideoSize)
                return BadRequest(new { message = "File too large. Maximum size is 25MB (Whisper API limit)." });

            try
            {
                using var stream = file.OpenReadStream();
                var result = await _openAiService.TranscribeAndSummarizeVideoAsync(stream, file.FileName);

                // Split transcript and summary
                var parts = result.Split("[AI SUMMARY]");
                var transcript = parts[0].Replace("[TRANSCRIPT]", "").Trim();
                var summary = parts.Length > 1 ? parts[1].Trim() : result;

                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (int.TryParse(userIdClaim, out int userId))
                {
                    _context.SummaryRecords.Add(new backend.Models.SummaryRecord
                    {
                        UserId = userId,
                        SourceName = file.FileName,
                        Content = summary,
                        WordCount = summary.Split(new char[] { ' ', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries).Length
                    });
                    await _context.SaveChangesAsync();
                }

                return Ok(new
                {
                    transcript,
                    summary,
                    fileName = file.FileName
                });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Video summarization error: {ex.Message}");
                // Always return the real error so the user/developer can act on it
                return StatusCode(500, new { message = ex.Message });
            }
        }
    }
}
