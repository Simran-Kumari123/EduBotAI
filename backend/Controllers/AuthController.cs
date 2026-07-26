using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class AuthController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IJwtTokenGenerator _jwtTokenGenerator;
        private readonly Microsoft.AspNetCore.Identity.PasswordHasher<User> _passwordHasher = new();

        public AuthController(AppDbContext context, IJwtTokenGenerator jwtTokenGenerator)
        {
            _context = context;
            _jwtTokenGenerator = jwtTokenGenerator;
        }

        public class RegisterDto
        {
            public required string Name { get; set; }
            public required string Email { get; set; }
            public required string Password { get; set; }
            public string Role { get; set; } = "Student";
        }

        [HttpPost("register")]
        public async Task<IActionResult> Register(RegisterDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Name) || dto.Name.Trim().Length < 2)
            {
                return BadRequest(new { message = "Name must be at least 2 characters long." });
            }

            if (!System.Text.RegularExpressions.Regex.IsMatch(dto.Name, @"^[a-zA-Z\s]+$"))
            {
                return BadRequest(new { message = "Name must contain only letters and spaces." });
            }

            if (string.IsNullOrWhiteSpace(dto.Email) || !new System.ComponentModel.DataAnnotations.EmailAddressAttribute().IsValid(dto.Email))
            {
                return BadRequest(new { message = "Please enter a valid email address." });
            }

            if (string.IsNullOrWhiteSpace(dto.Password) || dto.Password.Length < 6)
            {
                return BadRequest(new { message = "Password must be at least 6 characters long." });
            }

            if (!System.Text.RegularExpressions.Regex.IsMatch(dto.Password, @"^(?=.*[A-Za-z])(?=.*\d)"))
            {
                return BadRequest(new { message = "Password must contain at least one letter and one number." });
            }

            var allowedRoles = new[] { "Student", "Teacher", "Professional" };
            if (string.IsNullOrWhiteSpace(dto.Role) || !allowedRoles.Contains(dto.Role))
            {
                return BadRequest(new { message = "Please select a valid account type (Student, Teacher, or Professional)." });
            }

            if (await _context.Users.AnyAsync(u => u.Email == dto.Email))
            {
                return BadRequest(new { message = "Email already in use." });
            }

            var user = new User
            {
                Name = dto.Name.Trim(),
                Email = dto.Email.Trim().ToLowerInvariant(),
                Role = dto.Role,
                PasswordHash = ""
            };
            user.PasswordHash = _passwordHasher.HashPassword(user, dto.Password);

            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            return Ok(new { message = "Registration successful" });
        }

        public class LoginDto
        {
            public required string Email { get; set; }
            public required string Password { get; set; }
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login(LoginDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Email))
            {
                return BadRequest(new { message = "Email address is required." });
            }

            if (string.IsNullOrWhiteSpace(dto.Password))
            {
                return BadRequest(new { message = "Password is required." });
            }

            var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == normalizedEmail);

            if (user == null)
            {
                return Unauthorized(new { message = "Invalid email or password." });
            }

            bool passwordValid = false;
            try
            {
                var verificationResult = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, dto.Password);
                passwordValid = verificationResult != Microsoft.AspNetCore.Identity.PasswordVerificationResult.Failed;
            }
            catch (FormatException)
            {
                // Stored hash is not valid Base-64 (legacy plain-text password)
                // Fall through to plain-text check below
            }

            if (!passwordValid)
            {
                // Fallback check for plain-text password for backward compatibility with old test users
                if (user.PasswordHash != dto.Password)
                {
                    return Unauthorized(new { message = "Invalid email or password." });
                }

                // Migrate: re-hash the plain-text password so future logins use the proper hash
                user.PasswordHash = _passwordHasher.HashPassword(user, dto.Password);
                await _context.SaveChangesAsync();
            }

            // Generate real JWT token
            var token = _jwtTokenGenerator.GenerateToken(user.Id, user.Email);
            return Ok(new { token, name = user.Name, role = user.Role, message = "Login successful" });
        }
    }
}
