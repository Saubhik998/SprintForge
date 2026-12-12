using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using SprintForge.Api;
using SprintForge.Application;
using SprintForge.Domain;
using SprintForge.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
var appOptions = builder.Configuration.GetSection("App").Get<AppOptions>() ?? new();
if (!Uri.TryCreate(appOptions.AllowedOrigin, UriKind.Absolute, out var origin) || (!origin.IsLoopback && origin.Scheme != "https")) throw new InvalidOperationException("App:AllowedOrigin requires HTTPS outside loopback.");
var connection = builder.Configuration["Mongo:ConnectionString"] ?? "mongodb://127.0.0.1:27017";
var database = builder.Configuration["Mongo:Database"] ?? "sprintforge_dev";
if (string.IsNullOrWhiteSpace(database) || database.Contains('/')) throw new InvalidOperationException("Invalid Mongo database.");
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 64 * 1024);
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow);
builder.Services.Configure<AppOptions>(builder.Configuration.GetSection("App"));
builder.Services.AddSingleton(s => new MongoStore(
    s.GetRequiredService<IConfiguration>()["Mongo:ConnectionString"] ?? connection,
    s.GetRequiredService<IConfiguration>()["Mongo:Database"] ?? database));
builder.Services.AddSingleton<IStore>(s => s.GetRequiredService<MongoStore>());
builder.Services.AddScoped<WorkspaceService>();
builder.Services.AddSingleton<Connections>();
builder.Services.AddSingleton<IEvents, WorkspaceEvents>();
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddAuthentication("Session").AddScheme<AuthenticationSchemeOptions, SessionHandler>("Session", _ => { });
builder.Services.AddAuthorization();
builder.Services.AddAntiforgery(o => { o.HeaderName = "X-CSRF-TOKEN"; o.Cookie.Name = "sf_csrf"; o.Cookie.SameSite = SameSiteMode.Strict; o.Cookie.SecurePolicy = origin.Scheme == "https" ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest; });
builder.Services.AddSignalR(o => { o.MaximumReceiveMessageSize = 4096; o.EnableDetailedErrors = false; });
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = 429;
    o.AddPolicy("auth", c => RateLimitPartition.GetFixedWindowLimiter(c.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new() { PermitLimit = 30, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    o.AddPolicy("invites", c => RateLimitPartition.GetFixedWindowLimiter(c.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? c.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new() { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    o.OnRejected = (c, _) => new ValueTask(Problems.Write(c.HttpContext, 429, "rate_limited", "Too many requests. Please wait a minute."));
});
builder.Services.AddSingleton<LoginAttempts>();
builder.Services.AddSingleton<PasswordTiming>();
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear(); o.KnownProxies.Clear();
    if (IPAddress.TryParse(appOptions.TrustedProxy, out var proxy)) o.KnownProxies.Add(proxy);
    else o.KnownProxies.Add(IPAddress.Loopback);
});
var app = builder.Build();
await app.Services.GetRequiredService<MongoStore>().Initialize(CancellationToken.None);
if (appOptions.TrustedProxy != null) app.UseForwardedHeaders();
if (!app.Environment.IsDevelopment()) app.UseHsts();
app.Use(async (c, next) =>
{
    c.Response.Headers["X-Content-Type-Options"] = "nosniff";
    c.Response.Headers["Referrer-Policy"] = "no-referrer";
    c.Response.Headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
    c.Response.Headers.CacheControl = "no-store";
    try
    {
        if (c.Request.ContentLength > 64 * 1024) throw new DomainError(413, "body_too_large", "Request body cannot exceed 64 KiB.");
        if (origin.Scheme == "https" && !c.Request.IsHttps && !c.Request.Path.StartsWithSegments("/health")) throw new DomainError(400, "https_required", "HTTPS is required.");
        var unsafeMethod = !HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method) && !HttpMethods.IsOptions(c.Request.Method);
        var requestOrigin = c.Request.Headers.Origin.ToString();
        if ((unsafeMethod || c.Request.Path.StartsWithSegments("/hubs")) && requestOrigin.Length > 0 && requestOrigin != appOptions.AllowedOrigin)
            throw new DomainError(403, "invalid_origin", "Request origin is not allowed.");
        await next(c);
    }
    catch (DomainError e) { await Problems.Write(c, e.Status, e.Code, e.Message); }
    catch (AntiforgeryValidationException) { await Problems.Write(c, 400, "csrf_invalid", "Security token expired. Reload and try again."); }
    catch (BadHttpRequestException e) { await Problems.Write(c, e.StatusCode, "invalid_request", "The request body is invalid or too large."); }
    catch (OperationCanceledException) when (c.RequestAborted.IsCancellationRequested) { }
    catch (Exception e)
    {
        app.Logger.LogError(e, "Request failed {TraceId}", c.TraceIdentifier);
        if (!c.Response.HasStarted) await Problems.Write(c, 500, "server_error", "The request could not be completed. Please try again.");
    }
});
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.Use(async (c, next) =>
{
    if (c.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method) && !HttpMethods.IsOptions(c.Request.Method))
        await c.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(c);
    await next(c);
});
app.MapGet("/health/live", () => Results.Ok(new { status = "live" }));
app.MapGet("/health/ready", async (IStore store, CancellationToken ct) =>
{
    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct); timeout.CancelAfter(TimeSpan.FromSeconds(3));
    try { await store.Ping(timeout.Token); return Results.Ok(new { status = "ready" }); }
    catch (Exception e) when (e is not OutOfMemoryException) { return Results.StatusCode(503); }
});
app.MapGet("/api/auth/csrf", (HttpContext c, IAntiforgery csrf) => Results.Ok(new { token = csrf.GetAndStoreTokens(c).RequestToken }));
app.MapAuth();
app.MapWorkspaces();
app.MapHub<WorkspaceHub>("/hubs/workspaces", o => o.CloseOnAuthenticationExpiration = true);
app.Run();
public partial class Program;
