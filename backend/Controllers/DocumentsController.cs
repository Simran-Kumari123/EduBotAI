using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class DocumentsController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IWebHostEnvironment _environment;
        private readonly IPdfTextExtractorService _pdfExtractor;

        public DocumentsController(AppDbContext context, IWebHostEnvironment environment, IPdfTextExtractorService pdfExtractor)
        {
            _context = context;
            _environment = environment;
            _pdfExtractor = pdfExtractor;
        }

        private int GetUserIdFromToken()
        {
            var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (!int.TryParse(userIdClaim, out int userId))
            {
                throw new UnauthorizedAccessException("Invalid user token");
            }
            return userId;
        }

        [HttpPost("upload")]
        [Authorize]
        public async Task<IActionResult> Upload(IFormFile file)
        {
            // Get user ID from JWT token claims
            var userId = GetUserIdFromToken();

            // Verify user exists
            var user = await _context.Users.FindAsync(userId);
            if (user == null)
            {
                return Unauthorized(new { message = "User not found" });
            }

            // 2. Validate file
            if (file == null || file.Length == 0)
            {
                return BadRequest(new { message = "No file uploaded" });
            }

            const long maxFileSize = 10 * 1024 * 1024; // 10MB limit
            if (file.Length > maxFileSize)
            {
                return BadRequest(new { message = "File size exceeds the maximum limit of 10 MB." });
            }

            var allowedExtensions = new[] { ".pdf", ".txt" };
            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (!allowedExtensions.Contains(extension))
            {
                return BadRequest(new { message = "Only .pdf and .txt files are allowed." });
            }

            // 3. Ensure uploads directory exists
            var uploadsDir = Path.Combine(_environment.ContentRootPath, "uploads");
            if (!Directory.Exists(uploadsDir))
            {
                Directory.CreateDirectory(uploadsDir);
            }

            // 4. Save file
            var uniqueFileName = $"{Guid.NewGuid()}{extension}";
            var filePath = Path.Combine(uploadsDir, uniqueFileName);

            using (var stream = new FileStream(filePath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            // 5. Save to database
            var document = new Document
            {
                FileName = file.FileName,
                FilePath = filePath,
                UserId = userId
            };

            _context.Documents.Add(document);
            await _context.SaveChangesAsync();

            return Ok(new { message = "File uploaded successfully", documentId = document.Id });
        }

        private List<string> GetTopicsFromFileName(string fileName)
        {
            var topics = new List<string>();
            var lowerName = fileName.ToLower();

            if (lowerName.Contains("compiler") || lowerName.Contains("cd ") || lowerName.Contains("cd_") || lowerName.Contains("lexical") || lowerName.Contains("parser"))
            {
                topics.Add("Compiler Design");
                topics.Add("Lexical Analysis");
            }
            else if (lowerName.Contains("dbms") || lowerName.Contains("database") || lowerName.Contains("sql"))
            {
                topics.Add("Database Systems");
                topics.Add("SQL Queries");
            }
            else if (lowerName.Contains("ai ") || lowerName.Contains("ai_") || lowerName.Contains("artificial") || lowerName.Contains("intelligence") || lowerName.Contains("paper") || lowerName.Contains("bot"))
            {
                topics.Add("Artificial Intelligence");
                topics.Add("Machine Learning");
            }
            else if (lowerName.Contains("network") || lowerName.Contains("cn ") || lowerName.Contains("security"))
            {
                topics.Add("Computer Networks");
                topics.Add("Network Security");
            }
            else if (lowerName.Contains("os ") || lowerName.Contains("operating") || lowerName.Contains("process"))
            {
                topics.Add("Operating Systems");
                topics.Add("Process Management");
            }
            else
            {
                topics.Add("General Study");
                topics.Add("Reference Guide");
            }
            return topics;
        }

        [HttpGet]
        [Authorize]
        public async Task<IActionResult> GetDocuments()
        {
            // Get user ID from JWT token claims
            var userId = GetUserIdFromToken();

            // Verify user exists
            var user = await _context.Users.AnyAsync(u => u.Id == userId);
            if (!user)
            {
                return Unauthorized(new { message = "User not found" });
            }

            var documents = await _context.Documents
                .Where(d => d.UserId == userId)
                .OrderByDescending(d => d.UploadedAt)
                .ToListAsync();

            var result = new List<object>();
            foreach (var doc in documents)
            {
                int pages = 1;
                var extension = Path.GetExtension(doc.FilePath).ToLowerInvariant();
                if (extension == ".pdf" && System.IO.File.Exists(doc.FilePath))
                {
                    try
                    {
                        using (var pdf = UglyToad.PdfPig.PdfDocument.Open(doc.FilePath))
                        {
                            pages = pdf.NumberOfPages;
                        }
                    }
                    catch
                    {
                        pages = 1;
                    }
                }
                else if (System.IO.File.Exists(doc.FilePath))
                {
                    var len = new FileInfo(doc.FilePath).Length;
                    pages = (int)Math.Max(1, Math.Ceiling((double)len / 3000));
                }

                var topics = GetTopicsFromFileName(doc.FileName);

                result.Add(new
                {
                    doc.Id,
                    doc.FileName,
                    UploadedAt = doc.UploadedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                    Pages = pages,
                    Topics = topics
                });
            }

            return Ok(result);
        }

        [HttpGet("{id}/content")]
        [Authorize]
        public async Task<IActionResult> GetDocumentContent(int id)
        {
            var userId = GetUserIdFromToken();

            var document = await _context.Documents
                .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);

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

            return Ok(new { text, fileName = document.FileName });
        }

        [HttpDelete("{id}")]
        [Authorize]
        public async Task<IActionResult> DeleteDocument(int id)
        {
            var userId = GetUserIdFromToken();

            var document = await _context.Documents
                .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);

            if (document == null)
            {
                return NotFound(new { message = "Document not found." });
            }

            // Delete file from disk
            if (System.IO.File.Exists(document.FilePath))
            {
                System.IO.File.Delete(document.FilePath);
            }

            // Remove from database
            _context.Documents.Remove(document);
            await _context.SaveChangesAsync();

            return Ok(new { message = "Document deleted successfully." });
        }
    }
}
