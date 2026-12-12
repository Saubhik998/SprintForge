using System.Collections.Concurrent;
using Microsoft.AspNetCore.Identity;
using SprintForge.Application;
using SprintForge.Domain;
namespace SprintForge.Api;

public record RegisterRequest(string Email, string DisplayName, string Password);
public record LoginRequest(string Email, string Password);
public sealed class PasswordTiming(IPasswordHasher<User> hasher)
{
    // This hash equalizes verification work for unknown emails; it is never persisted as an account.
    public User Subject { get; } = new();
    public string Hash { get; } = hasher.HashPassword(new User(), Secrets.Token());
}
public sealed class LoginAttempts
{
    private readonly ConcurrentDictionary<string, (int Count, DateTime Until)> attempts = new();
    public void Check(string email)
    {
        if (attempts.TryGetValue(email, out var value) && value.Until > DateTime.UtcNow && value.Count >= 10)
            throw new DomainError(429, "rate_limited", "Too many login attempts. Try again in 15 minutes.");
    }
    public void Fail(string email)
    {
        if (attempts.Count > 10000) foreach (var key in attempts.Where(a => a.Value.Until < DateTime.UtcNow).Select(a => a.Key)) attempts.TryRemove(key, out _);
        attempts.AddOrUpdate(email, (1, DateTime.UtcNow.AddMinutes(15)), (_, v) => v.Until < DateTime.UtcNow ? (1, DateTime.UtcNow.AddMinutes(15)) : (v.Count + 1, v.Until));
    }
    public void Clear(string email) => attempts.TryRemove(email, out _);
}
public static class AuthEndpoints
{
    public static void MapAuth(this WebApplication app)
    {
        app.MapPost("/api/auth/register", async (RegisterRequest r, IStore store, IPasswordHasher<User> hasher, CancellationToken ct) =>
        {
            Rules.Require(r.Password is { Length: >= 12 and <= 128 }, "Password must be 12–128 characters.");
            var user = new User { Id = store.NewId(), EmailNormalized = Secrets.Email(r.Email), DisplayName = Rules.Text(r.DisplayName, 80, "Display name") };
            user.PasswordHash = hasher.HashPassword(user, r.Password); await store.AddUser(user, ct);
            return Results.Created("/api/auth/me", new UserDto(user.Id, user.EmailNormalized, user.DisplayName));
        }).RequireRateLimiting("auth");
        app.MapPost("/api/auth/login", async (LoginRequest r, HttpContext c, IStore store, IPasswordHasher<User> hasher, PasswordTiming timing, LoginAttempts attempts, Connections connections, CancellationToken ct) =>
        {
            var email = Secrets.Email(r.Email); attempts.Check(email);
            Rules.Require(r.Password is { Length: >= 1 and <= 128 }, "Enter a password.");
            var user = await store.UserByEmail(email, ct);
            var hash = user?.PasswordHash ?? timing.Hash;
            if (hasher.VerifyHashedPassword(user ?? timing.Subject, hash, r.Password) == PasswordVerificationResult.Failed || user?.Status != "Active")
            { attempts.Fail(email); throw new DomainError(401, "invalid_credentials", "Email or password is incorrect."); }
            attempts.Clear(email);
            if (c.Request.Cookies.TryGetValue("sf_session", out var old)) { await store.DeleteSession(Secrets.Hash(old), ct); connections.RevokeSession(Secrets.Hash(old)); }
            var token = Secrets.Token(); var expires = DateTime.UtcNow.AddHours(8);
            await store.AddSession(new Session { Id = store.NewId(), UserId = user.Id, TokenHash = Secrets.Hash(token), ExpiresAt = expires }, ct);
            c.Response.Cookies.Append("sf_session", token, new CookieOptions { HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = c.Request.IsHttps, Path = "/", Expires = expires, IsEssential = true });
            return Results.Ok(new UserDto(user.Id, user.EmailNormalized, user.DisplayName));
        }).RequireRateLimiting("auth");
        app.MapGet("/api/auth/me", (HttpContext c) => { var u = Problems.Actor(c); return new UserDto(u.Id, u.EmailNormalized, u.DisplayName); }).RequireAuthorization();
        app.MapPost("/api/auth/logout", async (HttpContext c, IStore store, Connections connections, CancellationToken ct) =>
        {
            var hash = Secrets.Hash(c.Request.Cookies["sf_session"]!); await store.DeleteSession(hash, ct); connections.RevokeSession(hash);
            c.Response.Cookies.Delete("sf_session", new CookieOptions { Path = "/", Secure = c.Request.IsHttps, SameSite = SameSiteMode.Lax }); return Results.Ok(new { signedOut = true });
        }).RequireAuthorization();
    }
}
