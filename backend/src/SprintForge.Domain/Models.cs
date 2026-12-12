namespace SprintForge.Domain;

public sealed class DomainError(int status, string code, string message) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
}

public static class Rules
{
    public static readonly string[] Statuses = ["Backlog", "Todo", "InProgress", "Review", "Done"];
    public static readonly string[] Roles = ["Owner", "Admin", "Member", "Viewer"];
    public static string Text(string? value, int max, string field)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Trim().Length > max) Fail($"{field} must contain 1–{max} characters.");
        return value!.Trim();
    }
    public static void Require(bool condition, string message) { if (!condition) Fail(message); }
    public static void Fail(string message) => throw new DomainError(422, "validation_failed", message);
    public static void Allow(string role, params string[] roles)
    {
        if (!roles.Contains(role)) throw new DomainError(403, "forbidden", "Your role does not allow this action.");
    }
    public static string Id() => Guid.NewGuid().ToString("N");
}

public sealed class User
{
    public string Id { get; set; } = "";
    public string EmailNormalized { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Status { get; set; } = "Active";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
public sealed class Session
{
    public string Id { get; set; } = "";
    public string TokenHash { get; set; } = "";
    public string UserId { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; }
}
public sealed class Member
{
    public string UserId { get; set; } = "";
    public string Role { get; set; } = "Member";
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
}
public sealed class Invite
{
    public string Id { get; set; } = Rules.Id();
    public string TokenHash { get; set; } = "";
    public string EmailNormalized { get; set; } = "";
    public string Role { get; set; } = "Member";
    public string InviterId { get; set; } = "";
    public DateTime ExpiresAt { get; set; }
    public DateTime? ConsumedAt { get; set; }
    public DateTime? RevokedAt { get; set; }
}
public sealed class Comment
{
    public string Id { get; set; } = Rules.Id();
    public string AuthorId { get; set; } = "";
    public string Text { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
public sealed class WorkTask
{
    public string Id { get; set; } = Rules.Id();
    public string Key { get; set; } = "";
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string Status { get; set; } = "Backlog";
    public string? AssigneeId { get; set; }
    public string Priority { get; set; } = "Medium";
    public DateTime? DueAt { get; set; }
    public int? Estimate { get; set; }
    public string? SprintId { get; set; }
    public bool Archived { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<Comment> Comments { get; set; } = [];
}
public sealed class Column
{
    public string Status { get; set; } = "";
    public List<string> TaskIds { get; set; } = [];
}
public sealed class Board
{
    public List<Column> Columns { get; set; } = Rules.Statuses.Select(s => new Column { Status = s }).ToList();
    public List<WorkTask> Tasks { get; set; } = [];
}
public sealed class Sprint
{
    public string Id { get; set; } = Rules.Id();
    public string Name { get; set; } = "";
    public DateTime StartAt { get; set; }
    public DateTime EndAt { get; set; }
    public string State { get; set; } = "Planned";
    public DateTime? CompletedAt { get; set; }
    public int CompletedCount { get; set; }
    public int TotalCount { get; set; }
}
public sealed class Activity
{
    public string Id { get; set; } = Rules.Id();
    public long Version { get; set; }
    public string ActorId { get; set; } = "";
    public string Type { get; set; } = "";
    public string? TaskId { get; set; }
    public string Summary { get; set; } = "";
    public DateTime At { get; set; } = DateTime.UtcNow;
}
public sealed class Notification
{
    public string Id { get; set; } = Rules.Id();
    public long Version { get; set; }
    public string RecipientId { get; set; } = "";
    public string Type { get; set; } = "";
    public string? TaskId { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
    public DateTime? ReadAt { get; set; }
}
public sealed class Workspace
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string OwnerId { get; set; } = "";
    public bool Archived { get; set; }
    public long Version { get; set; } = 1;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int NextTaskNumber { get; set; } = 1;
    public List<Member> Members { get; set; } = [];
    public List<Invite> Invites { get; set; } = [];
    public Board Board { get; set; } = new();
    public List<Sprint> Sprints { get; set; } = [];
    public List<Activity> Activity { get; set; } = [];
    public List<Notification> Notifications { get; set; } = [];

    public string Role(string userId) => Members.FirstOrDefault(m => m.UserId == userId)?.Role
        ?? throw new DomainError(404, "not_found", "Workspace not found.");
    public WorkTask Task(string id) => Board.Tasks.FirstOrDefault(t => t.Id == id && !t.Archived)
        ?? throw new DomainError(404, "not_found", "Task not found.");
    public Sprint Sprint(string id) => Sprints.FirstOrDefault(s => s.Id == id)
        ?? throw new DomainError(404, "not_found", "Sprint not found.");
    public void Event(string actor, string type, string summary, string? taskId = null)
    {
        Activity.Add(new Activity { ActorId = actor, Type = type, Summary = summary, TaskId = taskId, Version = Version + 1 });
        if (Activity.Count > 500) Activity.RemoveRange(0, Activity.Count - 500);
    }
    public void Notify(string actor, IEnumerable<string> recipients, string type, string taskId)
    {
        foreach (var recipient in recipients.Distinct().Where(r => r != actor && Members.Any(m => m.UserId == r)))
            Notifications.Add(new Notification { RecipientId = recipient, Type = type, TaskId = taskId, Version = Version + 1 });
        if (Notifications.Count > 500) Notifications.RemoveRange(0, Notifications.Count - 500);
    }
    public void Move(string taskId, string status, int index)
    {
        var task = Task(taskId);
        Rules.Require(Rules.Statuses.Contains(status), "Invalid status.");
        var target = Board.Columns.Single(c => c.Status == status);
        var available = target.TaskIds.Count - (target.TaskIds.Contains(taskId) ? 1 : 0);
        Rules.Require(index >= 0 && index <= available, "Move index is out of range.");
        foreach (var c in Board.Columns) c.TaskIds.Remove(taskId);
        target.TaskIds.Insert(index, taskId);
        task.Status = status;
        task.UpdatedAt = DateTime.UtcNow;
    }
    public void ArchiveTask(string id)
    {
        Task(id).Archived = true;
        foreach (var c in Board.Columns) c.TaskIds.Remove(id);
    }
    public void StartSprint(string id)
    {
        var sprint = Sprint(id);
        Rules.Require(sprint.State == "Planned" && Sprints.All(s => s.State != "Active"), "Only one sprint may be active. Start a planned sprint.");
        sprint.State = "Active";
    }
    public void CompleteSprint(string id)
    {
        var sprint = Sprint(id);
        Rules.Require(sprint.State == "Active", "Only an active sprint can be completed.");
        var tasks = Board.Tasks.Where(t => !t.Archived && t.SprintId == id).ToList();
        sprint.TotalCount = tasks.Count;
        sprint.CompletedCount = tasks.Count(t => t.Status == "Done");
        sprint.State = "Completed";
        sprint.CompletedAt = DateTime.UtcNow;
        foreach (var task in tasks.Where(t => t.Status != "Done")) task.SprintId = null;
    }
    public void ValidateBoard()
    {
        var ordered = Board.Columns.SelectMany(c => c.TaskIds).ToList();
        Rules.Require(ordered.Distinct().Count() == ordered.Count && ordered.Count == Board.Tasks.Count(t => !t.Archived), "Board order is inconsistent.");
        foreach (var c in Board.Columns)
            Rules.Require(c.TaskIds.All(id => Board.Tasks.Any(t => t.Id == id && !t.Archived && t.Status == c.Status)), "Task status and column must agree.");
    }
}
