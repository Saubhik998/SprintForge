using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using MongoDB.Driver;

namespace SprintForge.IntegrationTests;

public sealed class ApiFixture : IAsyncLifetime
{
    public string Database { get; } = "sprintforge_test_" + Guid.NewGuid().ToString("N");
    public WebApplicationFactory<Program> Factory { get; private set; } = null!;
    public Client Owner { get; private set; } = null!;
    public Client Bob { get; private set; } = null!;
    public Client Viewer { get; private set; } = null!;
    public Client Outsider { get; private set; } = null!;
    public async Task InitializeAsync()
    {
        Factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseEnvironment("Development").ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?> { ["Mongo:Database"] = Database })));
        Owner = await Account("Alice"); Bob = await Account("Bob"); Viewer = await Account("Viewer"); Outsider = await Account("Outsider");
    }
    public Client NewClient() => new(Factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false }));
    private async Task<Client> Account(string name)
    {
        var c = NewClient(); c.Email = $"{name.ToLowerInvariant()}-{Guid.NewGuid():N}@example.test";
        await c.Send("/auth/register", HttpMethod.Post, new { email = c.Email, displayName = name, password = "Test-password-12345" }, expected: 201);
        var user = await c.Send("/auth/login", HttpMethod.Post, new { email = c.Email, password = "Test-password-12345" }); c.UserId = user!["id"]!.GetValue<string>(); await c.Csrf(); return c;
    }
    public async Task<JsonNode> Workspace(Client? owner = null) => (await (owner ?? Owner).Send("/workspaces", HttpMethod.Post, new { name = "Integration workspace" }))!;
    public async Task<JsonNode> AddMember(JsonNode w, Client member, string role = "Member")
    {
        var id = w["id"]!.GetValue<string>();
        var invite = await Owner.Send($"/workspaces/{id}/invites", HttpMethod.Post, new { email = member.Email, role }, Version(w));
        return (await member.Send("/invites/accept", HttpMethod.Post, new { workspaceId = id, token = invite!["token"]!.GetValue<string>() }))!;
    }
    public static long Version(JsonNode w) => w["version"]!.GetValue<long>();
    public async Task DisposeAsync()
    {
        await Factory.DisposeAsync();
        if (!Database.StartsWith("sprintforge_test_", StringComparison.Ordinal)) throw new InvalidOperationException("Refusing to drop a non-test database.");
        var mongo = new MongoClient(Environment.GetEnvironmentVariable("Mongo__ConnectionString") ?? "mongodb://127.0.0.1:27017"); await mongo.DropDatabaseAsync(Database);
    }
}
public sealed class Client(HttpClient http)
{
    public HttpClient Http { get; } = http;
    public string Email { get; set; } = "";
    public string UserId { get; set; } = "";
    private string? token;
    public CookieContainer Cookies { get; } = new();
    private void Capture(HttpResponseMessage response)
    {
        if (response.Headers.TryGetValues("Set-Cookie", out var values)) foreach (var value in values) Cookies.SetCookies(new Uri("http://localhost"), value);
    }
    public async Task Csrf()
    {
        var response = await Http.GetAsync("/api/auth/csrf"); Capture(response); token = (await response.Content.ReadFromJsonAsync<JsonNode>())!["token"]!.GetValue<string>();
    }
    public async Task<HttpResponseMessage> Raw(string path, HttpMethod method, object? body = null, long? version = null, bool csrf = true)
    {
        if (csrf && token == null) await Csrf();
        var request = new HttpRequestMessage(method, "/api" + path);
        if (body != null) request.Content = JsonContent.Create(body);
        if (csrf) request.Headers.Add("X-CSRF-TOKEN", token);
        if (version != null) request.Headers.TryAddWithoutValidation("If-Match", $"\"{version}\"");
        var response = await Http.SendAsync(request); Capture(response); return response;
    }
    public async Task<JsonNode?> Send(string path, HttpMethod method, object? body = null, long? version = null, int expected = 200)
    {
        var response = await Raw(path, method, body, version); var text = await response.Content.ReadAsStringAsync();
        Assert.True((int)response.StatusCode == expected || (expected == 200 && response.StatusCode == HttpStatusCode.Created), $"{method} {path}: expected {expected}, got {(int)response.StatusCode}: {text}");
        return string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text);
    }
}
