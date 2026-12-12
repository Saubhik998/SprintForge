using System.Text;
using SprintForge.Application;
using SprintForge.Domain;
namespace SprintForge.Api;

public static class WorkspaceEndpoints
{
    private static readonly string[] Editors = ["Owner", "Admin", "Member"];
    private static readonly string[] Managers = ["Owner", "Admin"];
    private static readonly string[] Owners = ["Owner"];
    private static readonly string[] Everyone = Rules.Roles;
    private static async Task<IResult> Respond(Workspace w, HttpContext c, WorkspaceService service, CancellationToken ct)
    {
        c.Response.Headers.ETag = $"\"{w.Version}\"";
        return w.Archived ? Results.Ok(new { version = w.Version }) : Results.Ok(await service.Dto(w, Problems.Actor(c).Id, ct));
    }
    private static async Task<IResult> Change(string id, HttpContext c, WorkspaceService service, string[] roles, Action<Workspace> action, CancellationToken ct)
        => await Respond(await service.Mutate(id, Problems.Actor(c).Id, Problems.Version(c), roles, action, ct), c, service, ct);
    public static void MapWorkspaces(this WebApplication app)
    {
        var group = app.MapGroup("/api").RequireAuthorization();
        group.MapGet("/workspaces", async (HttpContext c, IStore store, CancellationToken ct) =>
            (await store.Workspaces(Problems.Actor(c).Id, ct)).Select(w => new WorkspaceSummary(w.Id, w.Name, w.Role(Problems.Actor(c).Id), w.Version, w.Members.Count, w.Board.Tasks.Count(t => !t.Archived))));
        group.MapPost("/workspaces", async (NameRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) =>
        {
            var w = await service.Create(r.Name, Problems.Actor(c).Id, ct); c.Response.Headers.ETag = $"\"{w.Version}\"";
            return Results.Created($"/api/workspaces/{w.Id}", await service.Dto(w, Problems.Actor(c).Id, ct));
        });
        group.MapGet("/workspaces/{id}", async (string id, HttpContext c, WorkspaceService service, CancellationToken ct) => await Respond(await service.Read(id, Problems.Actor(c).Id, ct), c, service, ct));
        group.MapPatch("/workspaces/{id}", (string id, NameRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Owners, w =>
        { w.Name = Rules.Text(r.Name, 80, "Workspace name"); w.Event(Problems.Actor(c).Id, "workspace.renamed", "Renamed the workspace"); }, ct));
        group.MapDelete("/workspaces/{id}", (string id, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Owners, w =>
        { w.Archived = true; w.Event(Problems.Actor(c).Id, "workspace.archived", "Archived the workspace"); }, ct));
        group.MapPost("/workspaces/{id}/invites", async (string id, InviteRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) =>
        {
            string token = "";
            var w = await service.Mutate(id, Problems.Actor(c).Id, Problems.Version(c), Managers, w => token = service.IssueInvite(w, r, Problems.Actor(c).Id), ct);
            c.Response.Headers.ETag = $"\"{w.Version}\"";
            return Results.Ok(new { token, workspaceId = id, version = w.Version, expiresAt = DateTime.UtcNow.AddHours(24) });
        }).RequireRateLimiting("invites");
        group.MapDelete("/workspaces/{id}/invites/{inviteId}", (string id, string inviteId, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Managers, w =>
        {
            var invite = w.Invites.FirstOrDefault(i => i.Id == inviteId) ?? throw new DomainError(404, "not_found", "Invitation not found.");
            invite.RevokedAt = DateTime.UtcNow; w.Event(Problems.Actor(c).Id, "invite.revoked", "Revoked an invitation");
        }, ct));
        group.MapPost("/invites/accept", async (AcceptRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) =>
            await Respond(await service.Accept(r.WorkspaceId, r.Token, Problems.Actor(c), ct), c, service, ct)).RequireRateLimiting("invites");
        group.MapPatch("/workspaces/{id}/members/{userId}", async (string id, string userId, RoleRequest r, HttpContext c, WorkspaceService service, IEvents events, CancellationToken ct) =>
        {
            var result = await Change(id, c, service, Owners, w => service.ChangeMember(w, userId, r.Role, Problems.Actor(c).Id), ct);
            await events.Revoke(id, userId); return result;
        });
        group.MapDelete("/workspaces/{id}/members/{userId}", async (string id, string userId, HttpContext c, WorkspaceService service, IEvents events, CancellationToken ct) =>
        {
            var result = await Change(id, c, service, Managers, w => service.ChangeMember(w, userId, null, Problems.Actor(c).Id), ct);
            await events.Revoke(id, userId); return result;
        });
        group.MapPost("/workspaces/{id}/tasks", (string id, TaskRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Editors, w => service.AddTask(w, r, Problems.Actor(c).Id), ct));
        group.MapPatch("/workspaces/{id}/tasks/{taskId}", (string id, string taskId, TaskRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Editors, w =>
        { var t = w.Task(taskId); service.SetTask(w, t, r, Problems.Actor(c).Id); w.Event(Problems.Actor(c).Id, "task.updated", $"Updated {t.Key}: {t.Title}", t.Id); }, ct));
        group.MapDelete("/workspaces/{id}/tasks/{taskId}", (string id, string taskId, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Editors, w =>
        { var t = w.Task(taskId); w.ArchiveTask(taskId); w.Event(Problems.Actor(c).Id, "task.archived", $"Archived {t.Key}", taskId); }, ct));
        group.MapPost("/workspaces/{id}/tasks/{taskId}/move", (string id, string taskId, MoveRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Editors, w =>
        { w.Move(taskId, r.ToStatus, r.ToIndex); w.Event(Problems.Actor(c).Id, "task.moved", $"Moved {w.Task(taskId).Key} to {r.ToStatus}", taskId); }, ct));
        group.MapPost("/workspaces/{id}/tasks/{taskId}/comments", (string id, string taskId, CommentRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Editors, w => service.Comment(w, taskId, r.Text, Problems.Actor(c).Id), ct));
        group.MapPost("/workspaces/{id}/sprints", (string id, SprintRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Managers, w =>
        {
            Rules.Require(w.Sprints.Count < 50, "At most 50 sprints including history."); var s = new Sprint(); WorkspaceService.SetSprint(s, r); w.Sprints.Add(s); w.Event(Problems.Actor(c).Id, "sprint.planned", $"Planned {s.Name}");
        }, ct));
        group.MapPatch("/workspaces/{id}/sprints/{sprintId}", (string id, string sprintId, SprintRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Managers, w =>
        { WorkspaceService.SetSprint(w.Sprint(sprintId), r); w.Event(Problems.Actor(c).Id, "sprint.updated", "Updated sprint plan"); }, ct));
        group.MapPost("/workspaces/{id}/sprints/{sprintId}/start", (string id, string sprintId, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Managers, w =>
        { w.StartSprint(sprintId); w.Event(Problems.Actor(c).Id, "sprint.started", $"Started {w.Sprint(sprintId).Name}"); }, ct));
        group.MapPost("/workspaces/{id}/sprints/{sprintId}/complete", (string id, string sprintId, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Managers, w =>
        { w.CompleteSprint(sprintId); w.Event(Problems.Actor(c).Id, "sprint.completed", $"Completed {w.Sprint(sprintId).Name}"); }, ct));
        group.MapGet("/workspaces/{id}/dashboard", async (string id, HttpContext c, WorkspaceService service, CancellationToken ct) =>
        { var w = await service.Read(id, Problems.Actor(c).Id, ct); c.Response.Headers.ETag = $"\"{w.Version}\""; return WorkspaceService.Metrics(w, DateTime.UtcNow); });
        group.MapGet("/workspaces/{id}/activity", async (string id, string? cursor, int? limit, string? taskId, HttpContext c, WorkspaceService service, CancellationToken ct) =>
        { var w = await service.Read(id, Problems.Actor(c).Id, ct); return Paginate(w.Activity.Where(a => taskId == null || a.TaskId == taskId), cursor, limit, a => a.Version, a => a.Id); });
        group.MapGet("/workspaces/{id}/notifications", async (string id, string? cursor, int? limit, HttpContext c, WorkspaceService service, CancellationToken ct) =>
        { var w = await service.Read(id, Problems.Actor(c).Id, ct); var inbox = w.Notifications.Where(n => n.RecipientId == Problems.Actor(c).Id).ToList(); return new { page = Paginate(inbox, cursor, limit, n => n.Version, n => n.Id), unread = inbox.Count(n => n.ReadAt == null) }; });
        group.MapPost("/workspaces/{id}/notifications/read", (string id, ReadRequest r, HttpContext c, WorkspaceService service, CancellationToken ct) => Change(id, c, service, Everyone, w =>
        {
            Rules.Require(r.NotificationIds is { Count: >= 1 and <= 100 }, "Choose 1–100 notification IDs.");
            foreach (var n in w.Notifications.Where(n => n.RecipientId == Problems.Actor(c).Id && r.NotificationIds.Contains(n.Id))) n.ReadAt ??= DateTime.UtcNow;
        }, ct));
    }
    private static Page<T> Paginate<T>(IEnumerable<T> values, string? cursor, int? limit, Func<T, long> version, Func<T, string> id)
    {
        var size = limit ?? 25; if (size < 1 || size > 100) throw new DomainError(400, "invalid_page", "Limit must be 1–100.");
        var sorted = values.OrderByDescending(version).ThenByDescending(id, StringComparer.Ordinal);
        IEnumerable<T> filtered = sorted;
        if (cursor != null)
        {
            string[] parts;
            try { parts = Encoding.UTF8.GetString(Convert.FromBase64String(cursor)).Split(':'); }
            catch (FormatException) { throw new DomainError(400, "invalid_cursor", "Invalid page cursor."); }
            if (parts.Length != 2 || !long.TryParse(parts[0], out var v) || parts[1].Length != 32) throw new DomainError(400, "invalid_cursor", "Invalid page cursor.");
            filtered = sorted.Where(x => version(x) < v || (version(x) == v && string.CompareOrdinal(id(x), parts[1]) < 0));
        }
        var items = filtered.Take(size + 1).ToList(); var more = items.Count > size; if (more) items.RemoveAt(size);
        var last = items.LastOrDefault(); var next = more && last != null ? Convert.ToBase64String(Encoding.UTF8.GetBytes($"{version(last)}:{id(last)}")) : null;
        return new(items, next);
    }
}
