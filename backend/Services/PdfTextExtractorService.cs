using UglyToad.PdfPig;

namespace backend.Services;

public interface IPdfTextExtractorService
{
    Task<string> ExtractTextAsync(string filePath);
}

public class PdfTextExtractorService : IPdfTextExtractorService
{
    private readonly ILogger<PdfTextExtractorService> _logger;

    public PdfTextExtractorService(ILogger<PdfTextExtractorService> logger)
    {
        _logger = logger;
    }

    public Task<string> ExtractTextAsync(string filePath)
    {
        return Task.Run(() => ExtractText(filePath));
    }

    private string ExtractText(string filePath)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(filePath))
            {
                throw new ArgumentException("File path cannot be null or empty.", nameof(filePath));
            }

            if (!File.Exists(filePath))
            {
                throw new FileNotFoundException($"PDF file not found at: {filePath}");
            }

            var extractedText = new System.Text.StringBuilder();

            using (var document = PdfDocument.Open(filePath))
            {
                foreach (var page in document.GetPages())
                {
                    var text = page.Text;
                    if (!string.IsNullOrEmpty(text))
                    {
                        extractedText.Append(text);
                    }
                }
            }

            _logger.LogInformation($"Successfully extracted text from PDF: {filePath}. Total length: {extractedText.Length} characters.");
            return extractedText.ToString();
        }
        catch (ArgumentException ex)
        {
            _logger.LogError($"Invalid argument: {ex.Message}");
            throw;
        }
        catch (FileNotFoundException ex)
        {
            _logger.LogError($"File not found: {ex.Message}");
            throw;
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError($"Invalid PDF file: {ex.Message}");
            throw new InvalidOperationException($"Failed to process PDF file: {ex.Message}", ex);
        }
        catch (Exception ex)
        {
            _logger.LogError($"Unexpected error while extracting PDF text: {ex.Message}");
            throw new Exception($"An unexpected error occurred while extracting PDF text: {ex.Message}", ex);
        }
    }
}
