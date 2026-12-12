using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using SprintForge.Domain;
namespace SprintForge.Application;

public static class Secrets
{
    public static string Token() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    public static string Email(string? email)
    {
        var normalized = (email ?? "").Trim().ToLowerInvariant();
        Rules.Require(normalized.Length <= 254 && MailAddress.TryCreate(normalized, out var parsed) && parsed.Address == normalized, "Enter a valid email address.");
        return normalized;
    }
}

public sealed class WorkspaceService(IStore store, IEvents events)
{
    public async Task<Workspace> Read(string id, string actor, CancellationToken ct)
    {
        var w = await store.Workspace(id, ct);
        if (w is null || w.Archived) throw new DomainError(404, "not_found", "Workspace not found.");
        w.Role(actor);
        return w;
    }
    public async Task<WorkspaceDto> Dto(Workspace w, string actor, CancellationToken ct)
    {
        var users = await store.Users(w.Members.Select(m => m.UserId), ct);
        var role = w.Role(actor);
        return new(w.Id, w.Name, w.OwnerId, w.Version, role,
            w.Members.Select(m => new MemberDto(m.UserId, users.FirstOrDefault(u => u.Id == m.UserId)?.DisplayName ?? "Former member", m.Role, m.JoinedAt)).ToList(),
            w.Board, w.Sprints, role is "Owner" or "Admin" ? w.Invites.Where(i => i.ConsumedAt == null && i.RevokedAt == null && i.ExpiresAt > DateTime.UtcNow).Select(i => new InviteDto(i.Id, i.EmailNormalized, i.Role, i.ExpiresAt)).ToList() : [], w.CreatedAt);
    }
    public async Task<Workspace> Create(string name, string actor, CancellationToken ct)
    {
        var w = new Workspace { Id = store.NewId(), Name = Rules.Text(name, 80, "Workspace name"), OwnerId = actor, Members = [new Member { UserId = actor, Role = "Owner" }] };
        w.Event(actor, "workspace.created", "Created the workspace");
        w.Activity[0].Version = 1;
        await store.AddWorkspace(w, ct);
        return w;
    }
    public async Task<Workspace> Mutate(string id, string actor, long expected, string[] roles, Action<Workspace> change, CancellationToken ct)
    {
        var w = await Read(id, actor, ct);
        var role = w.Role(actor);
        Rules.Allow(role, roles);
        if (w.Version != expected) throw Conflict(w.Version);
        change(w);
        w.Invites.RemoveAll(i => i.ExpiresAt <= DateTime.UtcNow || i.ConsumedAt != null || i.RevokedAt != null);
        w.ValidateBoard();
        w.Version++;
        w.UpdatedAt = DateTime.UtcNow;
        if (!await store.Replace(w, expected, actor, role, null, ct))
        {
            var current = await Read(id, actor, ct);
            Rules.Allow(current.Role(actor), roles);
            throw Conflict(current.Version);
        }
        await events.Changed(id, w.Version, ct);
        return w;
    }
    public static DomainError Conflict(long version) => new(409, "version_conflict", $"The workspace changed (current version {version}). Review the latest data and retry.");
    public void SetTask(Workspace w, WorkTask task, TaskRequest r, string actor)
    {
        task.Title = Rules.Text(r.Title, 120, "Title");
        Rules.Require((r.Description?.Length ?? 0) <= 2000, "Description cannot exceed 2000 characters.");
        Rules.Require(new[] { "Low", "Medium", "High", "Urgent" }.Contains(r.Priority), "Invalid priority.");
        Rules.Require(r.Estimate == null || r.Estimate is >= 0 and <= 100, "Estimate must be 0–100.");
        Rules.Require(r.AssigneeId == null || w.Members.Any(m => m.UserId == r.AssigneeId), "Assignee must be a current member.");
        Rules.Require(r.SprintId == null || r.SprintId == task.SprintId || w.Sprints.Any(s => s.Id == r.SprintId && s.State != "Completed"), "Choose a planned or active sprint.");
        Rules.Require(r.DueAt == null || r.DueAt.Value.Kind == DateTimeKind.Utc, "Due date must be UTC.");
        if (r.AssigneeId != null && r.AssigneeId != task.AssigneeId) w.Notify(actor, [r.AssigneeId], "task.assigned", task.Id);
        task.Description = r.Description ?? ""; task.Priority = r.Priority; task.AssigneeId = r.AssigneeId;
        task.Estimate = r.Estimate; task.DueAt = r.DueAt; task.SprintId = r.SprintId; task.UpdatedAt = DateTime.UtcNow;
    }
    public void AddTask(Workspace w, TaskRequest r, string actor)
    {
        Rules.Require(w.Board.Tasks.Count < 200, "Workspace is limited to 200 tasks including archived history.");
        var task = new WorkTask { Key = $"SF-{w.NextTaskNumber++}" };
        SetTask(w, task, r, actor);
        w.Board.Tasks.Add(task); w.Board.Columns[0].TaskIds.Add(task.Id);
        w.Event(actor, "task.created", $"Created {task.Key}: {task.Title}", task.Id);
    }
    public void Comment(Workspace w, string taskId, string text, string actor)
    {
        var task = w.Task(taskId);
        Rules.Require(task.Comments.Count < 20, "A task can have at most 20 comments.");
        text = Rules.Text(text, 500, "Comment");
        var recipients = task.Comments.Select(c => c.AuthorId).ToList();
        if (task.AssigneeId != null) recipients.Add(task.AssigneeId);
        task.Comments.Add(new Comment { AuthorId = actor, Text = text });
        w.Notify(actor, recipients, "task.commented", taskId);
        w.Event(actor, "task.commented", $"Commented on {task.Key}", taskId);
    }
    public string IssueInvite(Workspace w, InviteRequest r, string actor)
    {
        Rules.Require(r.Role is "Member" or "Viewer", "Invites must use Member or Viewer role.");
        var email = Secrets.Email(r.Email);
        w.Invites.RemoveAll(i => i.ExpiresAt <= DateTime.UtcNow || i.RevokedAt != null || i.ConsumedAt != null);
        Rules.Require(w.Invites.Count < 30, "At most 30 pending invites.");
        Rules.Require(!w.Invites.Any(i => i.EmailNormalized == email), "An invitation is already pending for this email.");
        var token = Secrets.Token();
        w.Invites.Add(new Invite { EmailNormalized = email, TokenHash = Secrets.Hash(token), Role = r.Role, InviterId = actor, ExpiresAt = DateTime.UtcNow.AddHours(24) });
        w.Event(actor, "invite.created", "Created a private invitation");
        return token;
    }
    public async Task<Workspace> Accept(string id, string token, User actor, CancellationToken ct)
    {
        Rules.Require(!string.IsNullOrWhiteSpace(token) && token.Length <= 200, "Invalid invitation.");
        var hash = Secrets.Hash(token);
        // Acceptance has no client version. Each retry revalidates the token, email and capacity.
        for (var attempt = 0; attempt < 4; attempt++)
        {
            var w = await store.Workspace(id, ct);
            var invite = w?.Invites.FirstOrDefault(i => i.TokenHash == hash && i.EmailNormalized == actor.EmailNormalized && i.ExpiresAt > DateTime.UtcNow && i.ConsumedAt == null && i.RevokedAt == null);
            if (w == null || w.Archived || invite == null) throw new DomainError(422, "invalid_invite", "Invitation is invalid, expired, already used, or belongs to another email.");
            Rules.Require(w.Members.Count < 30 && w.Members.All(m => m.UserId != actor.Id), "Already a member or workspace member limit reached.");
            var expected = w.Version;
            w.Members.Add(new Member { UserId = actor.Id, Role = invite.Role }); invite.ConsumedAt = DateTime.UtcNow;
            w.Event(actor.Id, "member.joined", "Joined the workspace"); w.Version++; w.UpdatedAt = DateTime.UtcNow;
            if (await store.Replace(w, expected, actor.Id, invite.Role, hash, ct)) { await events.Changed(id, w.Version, ct); return w; }
        }
        throw new DomainError(409, "version_conflict", "Workspace is busy. Retry accepting the invitation.");
    }
    public void ChangeMember(Workspace w, string target, string? newRole, string actor)
    {
        var member = w.Members.FirstOrDefault(m => m.UserId == target) ?? throw new DomainError(404, "not_found", "Member not found.");
        Rules.Require(member.Role != "Owner", "The owner cannot be removed or demoted.");
        if (w.Role(actor) == "Admin") Rules.Allow(member.Role, "Member", "Viewer");
        if (newRole != null)
        {
            Rules.Allow(w.Role(actor), "Owner");
            Rules.Require(newRole is "Admin" or "Member" or "Viewer", "Invalid role."); member.Role = newRole;
        }
        else
        {
            w.Members.Remove(member);
            foreach (var task in w.Board.Tasks.Where(t => !t.Archived && t.AssigneeId == target)) task.AssigneeId = null;
            w.Notifications.RemoveAll(n => n.RecipientId == target);
        }
        w.Event(actor, newRole == null ? "member.removed" : "member.role_changed", newRole == null ? "Removed a workspace member" : "Updated a member role");
    }
    public static void SetSprint(Sprint sprint, SprintRequest r)
    {
        Rules.Require(sprint.State == "Planned", "Only planned sprints may be edited.");
        Rules.Require(r.StartAt.Kind == DateTimeKind.Utc && r.EndAt.Kind == DateTimeKind.Utc && r.EndAt > r.StartAt, "Sprint end must be after start, with UTC dates.");
        sprint.Name = Rules.Text(r.Name, 80, "Sprint name"); sprint.StartAt = r.StartAt; sprint.EndAt = r.EndAt;
    }
    public static Dashboard Metrics(Workspace w, DateTime now)
    {
        var tasks = w.Board.Tasks.Where(t => !t.Archived).ToList(); var active = w.Sprints.FirstOrDefault(s => s.State == "Active");
        var sprintTasks = tasks.Where(t => active != null && t.SprintId == active.Id).ToList(); var done = sprintTasks.Count(t => t.Status == "Done");
        return new(tasks.Count(t => t.Status != "Done"), tasks.Count(t => t.Status == "Done"), tasks.Count(t => t.Status != "Done" && t.DueAt < now), tasks.Count, active?.Name, done, sprintTasks.Count, sprintTasks.Count == 0 ? 0 : 100d * done / sprintTasks.Count, w.Sprints.Where(s => s.State == "Completed").ToList());
    }
}
