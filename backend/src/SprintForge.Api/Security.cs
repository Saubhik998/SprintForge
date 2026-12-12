using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using SprintForge.Application;
using SprintForge.Domain;
namespace SprintForge.Api;

public sealed class AppOptions
{
    public string AllowedOrigin { get; set; } = "http://localhost:5173";
    public string? TrustedProxy { get; set; }
}
public sealed class SessionHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, IStore store)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Cookies.TryGetValue("sf_session", out var token) || token.Length > 200) return AuthenticateResult.NoResult();
        var session = await store.SessionByHash(Secrets.Hash(token), Context.RequestAborted);
        if (session == null) return AuthenticateResult.Fail("Session expired.");
        var user = await store.UserById(session.UserId, Context.RequestAborted);
        if (user == null || user.Status != "Active") return AuthenticateResult.Fail("Account unavailable.");
        Context.Items["user"] = user; Context.Items["session"] = session;
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user.Id), new Claim(ClaimTypes.Name, user.DisplayName)], Scheme.Name);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), new AuthenticationProperties { ExpiresUtc = session.ExpiresAt }, Scheme.Name));
    }
    protected override Task HandleChallengeAsync(AuthenticationProperties properties) => Problems.Write(Context, 401, "unauthenticated", "Please sign in to continue.");
    protected override Task HandleForbiddenAsync(AuthenticationProperties properties) => Problems.Write(Context, 403, "forbidden", "Access denied.");
}
public static class Problems
{
    public static Task Write(HttpContext context, int status, string code, string detail) => Results.Problem(statusCode: status, title: code.Replace('_', ' '), detail: detail,
        extensions: new Dictionary<string, object?> { ["code"] = code, ["traceId"] = context.TraceIdentifier }).ExecuteAsync(context);
    public static User Actor(HttpContext context) => (User)context.Items["user"]!;
    public static long Version(HttpContext context)
    {
        var raw = context.Request.Headers.IfMatch.ToString();
        if (string.IsNullOrEmpty(raw)) throw new DomainError(428, "version_required", "An If-Match version is required.");
        if (raw.Length < 3 || raw[0] != '"' || raw[^1] != '"' || !long.TryParse(raw[1..^1], out var version) || version < 1)
            throw new DomainError(400, "invalid_version", "If-Match must be a quoted workspace version.");
        return version;
    }
}
