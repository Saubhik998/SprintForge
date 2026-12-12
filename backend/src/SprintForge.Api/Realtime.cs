using System.Collections.Concurrent;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using SprintForge.Application;
using SprintForge.Domain;
namespace SprintForge.Api;

public sealed class Connections
{
    private readonly ConcurrentDictionary<string, (string User, string Hash, HubCallerContext Context, ConcurrentDictionary<string, byte> Groups)> connections = new();
    public void Add(HubCallerContext context, string user, string hash) => connections[context.ConnectionId] = (user, hash, context, new());
    public void Remove(string id) => connections.TryRemove(id, out _);
    public void Join(string id, string workspace) { if (connections.TryGetValue(id, out var c)) c.Groups[workspace] = 0; }
    public void Leave(string id, string workspace) { if (connections.TryGetValue(id, out var c)) c.Groups.TryRemove(workspace, out _); }
    public async Task Revoke(IHubContext<WorkspaceHub> hub, string workspace, string user)
    {
        foreach (var entry in connections.Where(c => c.Value.User == user && c.Value.Groups.ContainsKey(workspace)))
        { Leave(entry.Key, workspace); await hub.Groups.RemoveFromGroupAsync(entry.Key, workspace); entry.Value.Context.Abort(); }
    }
    public void RevokeSession(string hash) { foreach (var c in connections.Values.Where(c => c.Hash == hash)) c.Context.Abort(); }
}
[Authorize]
public sealed class WorkspaceHub(IStore store, WorkspaceService service, Connections connections) : Hub
{
    private string Actor => Context.UserIdentifier!;
    private string Hash => Secrets.Hash(Context.GetHttpContext()!.Request.Cookies["sf_session"] ?? "");
    public override async Task OnConnectedAsync() { await Validate(); connections.Add(Context, Actor, Hash); await base.OnConnectedAsync(); }
    private async Task Validate()
    {
        var session = await store.SessionByHash(Hash, Context.ConnectionAborted);
        var user = await store.UserById(Actor, Context.ConnectionAborted);
        if (session == null || session.UserId != Actor || user?.Status != "Active") { Context.Abort(); throw new HubException("Session expired."); }
    }
    public async Task<long> JoinWorkspace(string id)
    {
        await Validate();
        try
        {
            var w = await service.Read(id, Actor, Context.ConnectionAborted);
            await Groups.AddToGroupAsync(Context.ConnectionId, id); connections.Join(Context.ConnectionId, id);
            await service.Read(id, Actor, Context.ConnectionAborted);
            return w.Version;
        }
        catch (DomainError) { await Groups.RemoveFromGroupAsync(Context.ConnectionId, id); connections.Leave(Context.ConnectionId, id); throw new HubException("Workspace unavailable."); }
    }
    public async Task LeaveWorkspace(string id) { await Validate(); connections.Leave(Context.ConnectionId, id); await Groups.RemoveFromGroupAsync(Context.ConnectionId, id); }
    public override Task OnDisconnectedAsync(Exception? exception) { connections.Remove(Context.ConnectionId); return base.OnDisconnectedAsync(exception); }
}
public sealed class WorkspaceEvents(IHubContext<WorkspaceHub> hub, Connections connections, ILogger<WorkspaceEvents> logger) : IEvents
{
    public async Task Changed(string workspaceId, long version, CancellationToken ct)
    {
        try { await hub.Clients.Group(workspaceId).SendAsync("WorkspaceChanged", new { workspaceId, version }, CancellationToken.None); }
        catch (Exception e) when (e is not OutOfMemoryException) { logger.LogWarning(e, "Committed workspace {WorkspaceId} version {Version}; publication failed", workspaceId, version); }
    }
    public async Task Revoke(string workspaceId, string userId)
    {
        try { await connections.Revoke(hub, workspaceId, userId); }
        catch (Exception e) when (e is not OutOfMemoryException) { logger.LogWarning(e, "Transport cleanup failed after access change in {WorkspaceId}; database authorization remains authoritative", workspaceId); }
    }
}
