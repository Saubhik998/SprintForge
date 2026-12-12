using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using static SprintForge.IntegrationTests.ApiFixture;
namespace SprintForge.IntegrationTests;

public sealed class RealtimeTests(ApiFixture f) : IClassFixture<ApiFixture>
{
    private HubConnection Hub(Client client) => new HubConnectionBuilder().WithUrl("http://localhost/hubs/workspaces", options =>
    {
        options.Transports = HttpTransportType.LongPolling;
        options.HttpMessageHandlerFactory = _ => f.Factory.Server.CreateHandler();
        options.Cookies = client.Cookies;
        var cookie = client.Cookies.GetCookieHeader(new Uri("http://localhost"));
        if (!string.IsNullOrEmpty(cookie)) options.Headers["Cookie"] = cookie;
    }).Build();
    [Fact]
    public async Task Authorized_subscribers_receive_only_committed_versions_and_revoked_members_cannot_rejoin()
    {
        var w = await f.AddMember(await f.Workspace(), f.Bob); var id = w["id"]!.GetValue<string>();
        await using var bob = Hub(f.Bob); await bob.StartAsync(); var joinedVersion = await bob.InvokeAsync<long>("JoinWorkspace", id); Assert.Equal(Version(w), joinedVersion);
        var observed = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
        bob.On<JsonObject>("WorkspaceChanged", payload => observed.TrySetResult(payload));
        w = (await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Published after commit" }, Version(w)))!;
        var invalidation = await observed.Task.WaitAsync(TimeSpan.FromSeconds(5)); Assert.Equal(Version(w), invalidation["version"]!.GetValue<long>());
        Assert.Equal(new[] { "version", "workspaceId" }, invalidation.Select(p => p.Key).Order().ToArray());
        await using var outsider = Hub(f.Outsider); await outsider.StartAsync(); await Assert.ThrowsAsync<HubException>(() => outsider.InvokeAsync<long>("JoinWorkspace", id));
        await f.Owner.Send($"/workspaces/{id}/members/{f.Bob.UserId}", HttpMethod.Delete, version: Version(w));
        await using var removed = Hub(f.Bob); await removed.StartAsync(); await Assert.ThrowsAsync<HubException>(() => removed.InvokeAsync<long>("JoinWorkspace", id));
        await f.Bob.Send($"/workspaces/{id}", HttpMethod.Get, expected: 404);
    }
    [Fact]
    public async Task Anonymous_hub_connections_are_rejected()
    {
        await using var anonymous = Hub(f.NewClient()); await Assert.ThrowsAsync<HttpRequestException>(() => anonymous.StartAsync());
    }
}
