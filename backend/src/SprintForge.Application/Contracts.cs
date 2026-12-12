using SprintForge.Domain;
namespace SprintForge.Application;

public interface IStore
{
    string NewId();
    Task<User?> UserByEmail(string email, CancellationToken ct);
    Task<User?> UserById(string id, CancellationToken ct);
    Task<List<User>> Users(IEnumerable<string> ids, CancellationToken ct);
    Task AddUser(User user, CancellationToken ct);
    Task AddSession(Session session, CancellationToken ct);
    Task<Session?> SessionByHash(string hash, CancellationToken ct);
    Task DeleteSession(string hash, CancellationToken ct);
    Task<List<Workspace>> Workspaces(string actor, CancellationToken ct);
    Task<Workspace?> Workspace(string id, CancellationToken ct);
    Task AddWorkspace(Workspace workspace, CancellationToken ct);
    Task<bool> Replace(Workspace workspace, long expectedVersion, string actor, string role, string? inviteHash, CancellationToken ct);
    Task Ping(CancellationToken ct);
}
public interface IEvents
{
    Task Changed(string workspaceId, long version, CancellationToken ct);
    Task Revoke(string workspaceId, string userId);
}
public record UserDto(string Id, string Email, string DisplayName);
public record MemberDto(string UserId, string DisplayName, string Role, DateTime JoinedAt);
public record InviteDto(string Id, string Email, string Role, DateTime ExpiresAt);
public record WorkspaceDto(string Id, string Name, string OwnerId, long Version, string Role, List<MemberDto> Members, Board Board, List<Sprint> Sprints, List<InviteDto> Invites, DateTime CreatedAt);
public record WorkspaceSummary(string Id, string Name, string Role, long Version, int MemberCount, int TaskCount);
public record NameRequest(string Name);
public record InviteRequest(string Email, string Role);
public record AcceptRequest(string WorkspaceId, string Token);
public record RoleRequest(string Role);
public record TaskRequest(string Title, string? Description = "", string? AssigneeId = null, string Priority = "Medium", DateTime? DueAt = null, int? Estimate = null, string? SprintId = null);
public record MoveRequest(string ToStatus, int ToIndex);
public record CommentRequest(string Text);
public record SprintRequest(string Name, DateTime StartAt, DateTime EndAt);
public record ReadRequest(List<string> NotificationIds);
public record Page<T>(List<T> Items, string? NextCursor);
public record Dashboard(int Open, int Done, int Overdue, int Total, string? ActiveSprintName, int SprintDone, int SprintTotal, double SprintPercentage, List<Sprint> History);
