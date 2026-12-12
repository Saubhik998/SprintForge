using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using SprintForge.Api;
using SprintForge.Application;
using SprintForge.Infrastructure;
using static SprintForge.IntegrationTests.ApiFixture;
namespace SprintForge.IntegrationTests;

public sealed class ResilienceTests(ApiFixture f) : IClassFixture<ApiFixture>
{
    [Fact]
    public async Task Publication_failure_does_not_undo_the_acknowledged_mongo_write_and_another_host_reads_it()
    {
        await using var host = f.Factory.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<IHubContext<WorkspaceHub>, BrokenHub>()));
        var c = new Client(host.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true }));
        await c.Send("/auth/login", HttpMethod.Post, new { email = f.Owner.Email, password = "Test-password-12345" }); await c.Csrf();
        var w = (await c.Send("/workspaces", HttpMethod.Post, new { name = "Survives transport failure" }))!; var id = w["id"]!.GetValue<string>();
        w = (await c.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Durably committed" }, Version(w)))!;
        var readFromOtherHost = await f.Owner.Send($"/workspaces/{id}", HttpMethod.Get);
        Assert.Equal(Version(w), Version(readFromOtherHost!)); Assert.Equal("Durably committed", readFromOtherHost!["board"]!["tasks"]![0]!["title"]!.GetValue<string>());
    }
    [Fact]
    public async Task Readiness_returns_503_when_database_cannot_be_reached_but_liveness_remains_200()
    {
        await using var host = f.Factory.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<IStore>(new MongoStore("mongodb://127.0.0.1:1", f.Database))));
        var c = host.CreateClient(); Assert.Equal(HttpStatusCode.ServiceUnavailable, (await c.GetAsync("/health/ready")).StatusCode); Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/health/live")).StatusCode);
    }
    [Fact]
    public async Task Foreign_origin_and_oversized_requests_are_rejected()
    {
        var c = f.NewClient(); using var origin = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login"); origin.Headers.Add("Origin", "https://untrusted.example");
        Assert.Equal(HttpStatusCode.Forbidden, (await c.Http.SendAsync(origin)).StatusCode);
        using var oversized = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login") { Content = new StringContent(new string('x', 65537)) };
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await c.Http.SendAsync(oversized)).StatusCode);
    }
    private sealed class BrokenHub : IHubContext<WorkspaceHub>
    {
        public IHubClients Clients { get; } = new BrokenClients();
        public IGroupManager Groups { get; } = new GroupManager();
    }
    private sealed class BrokenClient : IClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) => throw new IOException("Transport unavailable in isolated publication test.");
    }
    private sealed class BrokenClients : IHubClients
    {
        private static readonly IClientProxy Proxy = new BrokenClient();
        public IClientProxy All => Proxy;
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => Proxy;
        public IClientProxy Client(string connectionId) => Proxy;
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => Proxy;
        public IClientProxy Group(string groupName) => Proxy;
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => Proxy;
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => Proxy;
        public IClientProxy User(string userId) => Proxy;
        public IClientProxy Users(IReadOnlyList<string> userIds) => Proxy;
    }
    private sealed class GroupManager : IGroupManager
    {
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }
}
