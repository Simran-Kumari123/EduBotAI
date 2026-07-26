using backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class PdfController : ControllerBase
    {
        private readonly IPdfTextExtractorService _pdfExtractor;
        private readonly ILogger<PdfController> _logger;
        private readonly IWebHostEnvironment _environment;

        public PdfController(
            IPdfTextExtractorService pdfExtractor,
            ILogger<PdfController> logger,
            IWebHostEnvironment environment)
        {
            _pdfExtractor = pdfExtractor;
            _logger = logger;
            _environment = environment;
        }

        [HttpPost("extract")]
        public async Task<IActionResult> ExtractPdfText(IFormFile file)
        {
            try
            {
                // 1. Validate file is provided
                if (file == null || file.Length == 0)
                {
                    _logger.LogWarning("PDF extraction attempted with no file.");
                    return BadRequest(new { message = "No file uploaded" });
                }

                // 2. Validate file is PDF
                var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
                if (extension != ".pdf")
                {
                    _logger.LogWarning($"PDF extraction attempted with invalid file type: {extension}");
                    return BadRequest(new { message = "File must be a PDF (.pdf)" });
                }

                // 3. Validate file size (optional - e.g., max 10MB)
                const long maxFileSize = 10 * 1024 * 1024; // 10MB
                if (file.Length > maxFileSize)
                {
                    _logger.LogWarning($"PDF file exceeds maximum size limit: {file.Length} bytes");
                    return BadRequest(new { message = "File size exceeds maximum limit (10MB)" });
                }

                // 4. Create temporary directory for uploads
                var tempDir = Path.Combine(_environment.ContentRootPath, "temp_extracts");
                if (!Directory.Exists(tempDir))
                {
                    Directory.CreateDirectory(tempDir);
                }

                // 5. Save file temporarily
                var tempFileName = $"{Guid.NewGuid()}.pdf";
                var tempFilePath = Path.Combine(tempDir, tempFileName);

                using (var stream = new FileStream(tempFilePath, FileMode.Create))
                {
                    await file.CopyToAsync(stream);
                }

                _logger.LogInformation($"Temporary PDF file saved: {tempFilePath}");

                try
                {
                    // 6. Extract text using the service
                    var extractedText = await _pdfExtractor.ExtractTextAsync(tempFilePath);

                    if (string.IsNullOrEmpty(extractedText))
                    {
                        _logger.LogWarning($"No text extracted from PDF: {tempFilePath}");
                    }

                    _logger.LogInformation($"Successfully extracted {extractedText.Length} characters from PDF");

                    // 7. Return extracted text
                    return Ok(new { text = extractedText });
                }
                catch (InvalidOperationException ex)
                {
                    _logger.LogError($"Invalid PDF format: {ex.Message}");
                    return BadRequest(new { message = "Invalid PDF format or file is corrupted" });
                }
                catch (Exception ex)
                {
                    _logger.LogError($"Error extracting PDF text: {ex.Message}");
                    return StatusCode(500, new { message = "An error occurred while extracting PDF text", error = ex.Message });
                }
                finally
                {
                    // 8. Clean up temporary file
                    try
                    {
                        if (System.IO.File.Exists(tempFilePath))
                        {
                            System.IO.File.Delete(tempFilePath);
                            _logger.LogInformation($"Temporary PDF file deleted: {tempFilePath}");
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError($"Error deleting temporary file: {ex.Message}");
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError($"Unexpected error in ExtractPdfText: {ex.Message}");
                return StatusCode(500, new { message = "An unexpected error occurred", error = ex.Message });
            }
        }
    }
}
