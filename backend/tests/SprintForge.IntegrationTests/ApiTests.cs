using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using MongoDB.Bson;
using MongoDB.Driver;
using SprintForge.Application;
using SprintForge.Domain;
using SprintForge.Infrastructure;
using static SprintForge.IntegrationTests.ApiFixture;
namespace SprintForge.IntegrationTests;

public class ApiTests(ApiFixture f) : IClassFixture<ApiFixture>
{
    [Fact]
    public async Task Concurrent_revocation_and_member_write_cannot_overwrite_each_other()
    {
        var w = await f.AddMember(await f.Workspace(), f.Bob);
        var id = w["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Race-safe task", assigneeId = f.Bob.UserId }, Version(w)))!;
        var taskId = w["board"]!["tasks"]![0]!["id"]!.GetValue<string>();
        var stale = Version(w);
        var responses = await Task.WhenAll(
            f.Owner.Raw($"/workspaces/{id}/members/{f.Bob.UserId}", HttpMethod.Delete, version: stale),
            f.Bob.Raw($"/workspaces/{id}/tasks/{taskId}/move", HttpMethod.Post, new { toStatus = "InProgress", toIndex = 0 }, stale));
        Assert.Single(responses, response => response.IsSuccessStatusCode);
        Assert.Single(responses, response => response.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.NotFound);
        w = (await f.Owner.Send($"/workspaces/{id}", HttpMethod.Get))!;
        if (w["members"]!.AsArray().Any(m => m!["userId"]!.GetValue<string>() == f.Bob.UserId))
            w = (await f.Owner.Send($"/workspaces/{id}/members/{f.Bob.UserId}", HttpMethod.Delete, version: Version(w)))!;
        Assert.Null(w["board"]!["tasks"]![0]!["assigneeId"]);
        Assert.Single(w["board"]!["tasks"]!.AsArray());
        await f.Bob.Send($"/workspaces/{id}/tasks/{taskId}/move", HttpMethod.Post, new { toStatus = "Done", toIndex = 0 }, stale, 404);
    }
    [Fact]
    public async Task Real_auth_csrf_hashing_and_revocation()
    {
        var c = f.NewClient(); await c.Send("/auth/me", HttpMethod.Get, expected: 401);
        var noCsrf = await c.Raw("/auth/login", HttpMethod.Post, new { email = f.Owner.Email, password = "Test-password-12345" }, csrf: false); Assert.Equal(HttpStatusCode.BadRequest, noCsrf.StatusCode);
        await c.Send("/auth/login", HttpMethod.Post, new { email = f.Owner.Email, password = "incorrect-password" }, expected: 401);
        await c.Send("/auth/login", HttpMethod.Post, new { email = f.Owner.Email, password = "Test-password-12345" }); await c.Csrf();
        var me = await c.Send("/auth/me", HttpMethod.Get); Assert.Equal(f.Owner.UserId, me!["id"]!.GetValue<string>()); Assert.Null(me["passwordHash"]);
        var mongo = new MongoClient("mongodb://127.0.0.1:27017").GetDatabase(f.Database);
        var user = await mongo.GetCollection<BsonDocument>("users").Find(new BsonDocument("emailNormalized", f.Owner.Email)).FirstAsync();
        Assert.DoesNotContain("Test-password", user["passwordHash"].AsString);
        var sessions = await mongo.GetCollection<BsonDocument>("sessions").Find(FilterDefinition<BsonDocument>.Empty).ToListAsync(); Assert.All(sessions, s => Assert.Equal(64, s["tokenHash"].AsString.Length));
        await c.Send("/auth/logout", HttpMethod.Post); await c.Send("/auth/me", HttpMethod.Get, expected: 401);
    }
    [Fact]
    public async Task Duplicate_normalized_email_and_password_validation()
    {
        var c = f.NewClient();
        await c.Send("/auth/register", HttpMethod.Post, new { email = " " + f.Owner.Email.ToUpperInvariant() + " ", displayName = "Other", password = "Test-password-12345" }, expected: 409);
        await c.Send("/auth/register", HttpMethod.Post, new { email = "valid@example.test", displayName = "Other", password = "short" }, expected: 422);
    }
    [Fact]
    public async Task Session_expiry_is_enforced_without_waiting_for_ttl_cleanup()
    {
        var c = f.NewClient(); await c.Send("/auth/login", HttpMethod.Post, new { email = f.Outsider.Email, password = "Test-password-12345" });
        var mongo = new MongoClient("mongodb://127.0.0.1:27017").GetDatabase(f.Database).GetCollection<BsonDocument>("sessions");
        await mongo.UpdateManyAsync(new BsonDocument("userId", f.Outsider.UserId), Builders<BsonDocument>.Update.Set("expiresAt", DateTime.UtcNow.AddMinutes(-1)));
        await c.Send("/auth/me", HttpMethod.Get, expected: 401);
        await f.Outsider.Csrf(); await f.Outsider.Send("/auth/login", HttpMethod.Post, new { email = f.Outsider.Email, password = "Test-password-12345" }); await f.Outsider.Csrf();
    }
    [Fact]
    public async Task Workspace_isolation_viewer_denial_and_owner_protection()
    {
        var w = await f.Workspace(); var id = w["id"]!.GetValue<string>();
        await f.Bob.Send($"/workspaces/{id}", HttpMethod.Get, expected: 404);
        w = await f.AddMember(w, f.Viewer, "Viewer");
        await f.Viewer.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Forbidden" }, Version(w), 403);
        await f.Owner.Send($"/workspaces/{id}/members/{f.Owner.UserId}", HttpMethod.Delete, version: Version(w), expected: 422);
        var snapshot = await f.Viewer.Send($"/workspaces/{id}", HttpMethod.Get); Assert.Empty(snapshot!["invites"]!.AsArray()); Assert.Null(snapshot["notifications"]);
    }
    [Fact]
    public async Task Invitation_matches_email_expires_and_cannot_be_replayed()
    {
        var w = await f.Workspace(); var id = w["id"]!.GetValue<string>();
        var invite = await f.Owner.Send($"/workspaces/{id}/invites", HttpMethod.Post, new { email = f.Bob.Email, role = "Member" }, Version(w));
        var accept = new { workspaceId = id, token = invite!["token"]!.GetValue<string>() };
        await f.Viewer.Send("/invites/accept", HttpMethod.Post, accept, expected: 422);
        w = (await f.Bob.Send("/invites/accept", HttpMethod.Post, accept))!;
        await f.Bob.Send("/invites/accept", HttpMethod.Post, accept, expected: 422);
        Assert.Equal(2, w["members"]!.AsArray().Count);
        invite = await f.Owner.Send($"/workspaces/{id}/invites", HttpMethod.Post, new { email = f.Viewer.Email, role = "Viewer" }, Version(w));
        var mongo = new MongoClient("mongodb://127.0.0.1:27017").GetDatabase(f.Database).GetCollection<BsonDocument>("workspaces");
        await mongo.UpdateOneAsync(new BsonDocument("_id", ObjectId.Parse(id)), Builders<BsonDocument>.Update.Set("invites.$[].expiresAt", DateTime.UtcNow.AddDays(-1)));
        await f.Viewer.Send("/invites/accept", HttpMethod.Post, new { workspaceId = id, token = invite!["token"]!.GetValue<string>() }, expected: 422);
    }
    [Fact]
    public async Task Concurrent_http_writes_have_exactly_one_winner_and_matching_audit()
    {
        var w = await f.Workspace(); var id = w["id"]!.GetValue<string>(); var v = Version(w);
        var responses = await Task.WhenAll(f.Owner.Raw($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "First" }, v), f.Owner.Raw($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Second" }, v));
        Assert.Single(responses, r => r.IsSuccessStatusCode); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        w = (await f.Owner.Send($"/workspaces/{id}", HttpMethod.Get))!; Assert.Equal(v + 1, Version(w)); Assert.Single(w["board"]!["tasks"]!.AsArray());
        var activity = await f.Owner.Send($"/workspaces/{id}/activity", HttpMethod.Get); Assert.Equal(2, activity!["items"]!.AsArray().Count);
        await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Missing version" }, expected: 428);
    }
    [Fact]
    public async Task Task_comments_inbox_and_removal_are_atomic_and_scoped()
    {
        var w = await f.AddMember(await f.Workspace(), f.Bob); var id = w["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Ship", assigneeId = f.Bob.UserId }, Version(w)))!;
        var taskId = w["board"]!["tasks"]![0]!["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/tasks/{taskId}/comments", HttpMethod.Post, new { text = "Ready for your review" }, Version(w)))!;
        var inbox = await f.Bob.Send($"/workspaces/{id}/notifications", HttpMethod.Get); Assert.Equal(2, inbox!["unread"]!.GetValue<int>());
        var ownerInbox = await f.Owner.Send($"/workspaces/{id}/notifications", HttpMethod.Get); Assert.Equal(0, ownerInbox!["unread"]!.GetValue<int>());
        var oldVersion = Version(w); w = (await f.Owner.Send($"/workspaces/{id}/members/{f.Bob.UserId}", HttpMethod.Delete, version: oldVersion))!;
        Assert.Null(w["board"]!["tasks"]![0]!["assigneeId"]); Assert.Single(w["board"]!["tasks"]![0]!["comments"]!.AsArray());
        await f.Bob.Send($"/workspaces/{id}/tasks/{taskId}/move", HttpMethod.Post, new { toStatus = "Done", toIndex = 0 }, oldVersion, 404);
        await f.Bob.Send($"/workspaces/{id}/notifications", HttpMethod.Get, expected: 404);
    }
    [Fact]
    public async Task Sprints_dashboard_and_completed_snapshots_derive_from_persisted_tasks()
    {
        var w = await f.Workspace(); var id = w["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/sprints", HttpMethod.Post, new { name = "Sprint one", startAt = DateTime.UtcNow, endAt = DateTime.UtcNow.AddDays(14) }, Version(w)))!;
        var sid = w["sprints"]![0]!["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "First", sprintId = sid, dueAt = DateTime.UtcNow.AddDays(-1) }, Version(w)))!;
        w = (await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "Second", sprintId = sid }, Version(w)))!;
        w = (await f.Owner.Send($"/workspaces/{id}/sprints/{sid}/start", HttpMethod.Post, version: Version(w)))!;
        var tid = w["board"]!["tasks"]![1]!["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/tasks/{tid}/move", HttpMethod.Post, new { toStatus = "Done", toIndex = 0 }, Version(w)))!;
        var d = await f.Owner.Send($"/workspaces/{id}/dashboard", HttpMethod.Get); Assert.Equal(1, d!["overdue"]!.GetValue<int>()); Assert.Equal(50, d["sprintPercentage"]!.GetValue<double>());
        w = (await f.Owner.Send($"/workspaces/{id}/sprints/{sid}/complete", HttpMethod.Post, version: Version(w)))!;
        Assert.Equal(2, w["sprints"]![0]!["totalCount"]!.GetValue<int>()); Assert.Equal(1, w["sprints"]![0]!["completedCount"]!.GetValue<int>()); Assert.Null(w["board"]!["tasks"]![0]!["sprintId"]);
    }
    [Fact]
    public async Task Assignment_dates_limits_and_invalid_cursor_are_validated()
    {
        var w = await f.Workspace(); var id = w["id"]!.GetValue<string>();
        await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = "No", assigneeId = f.Bob.UserId }, Version(w), 422);
        await f.Owner.Send($"/workspaces/{id}/sprints", HttpMethod.Post, new { name = "Invalid", startAt = DateTime.UtcNow, endAt = DateTime.UtcNow.AddDays(-1) }, Version(w), 422);
        await f.Owner.Send($"/workspaces/{id}/tasks", HttpMethod.Post, new { title = new string('x', 121) }, Version(w), 422);
        await f.Owner.Send($"/workspaces/{id}/activity?cursor=garbage", HttpMethod.Get, expected: 400);
        await f.Owner.Send($"/workspaces/{id}/activity?limit=101", HttpMethod.Get, expected: 400);
    }
    [Fact]
    public async Task Admin_cannot_elevate_or_modify_other_admins()
    {
        var w = await f.AddMember(await f.Workspace(), f.Bob); var id = w["id"]!.GetValue<string>();
        w = (await f.Owner.Send($"/workspaces/{id}/members/{f.Bob.UserId}", HttpMethod.Patch, new { role = "Admin" }, Version(w)))!;
        await f.Bob.Send($"/workspaces/{id}/members/{f.Bob.UserId}", HttpMethod.Patch, new { role = "Owner" }, Version(w), 403);
        await f.Bob.Send($"/workspaces/{id}", HttpMethod.Patch, new { name = "Not allowed" }, Version(w), 403);
        await f.Bob.Send($"/workspaces/{id}/members/{f.Owner.UserId}", HttpMethod.Delete, version: Version(w), expected: 422);
    }
    [Fact]
    public async Task Bson_capacity_is_measured_and_rejected_before_write()
    {
        var store = new MongoStore("mongodb://127.0.0.1:27017", f.Database); var w = await f.Workspace();
        var aggregate = await store.Workspace(w["id"]!.GetValue<string>(), CancellationToken.None); aggregate!.Board.Tasks.Add(new WorkTask { Description = new string('x', 12 * 1024 * 1024) });
        var error = await Assert.ThrowsAsync<DomainError>(() => store.Replace(aggregate, aggregate.Version, f.Owner.UserId, "Owner", null, CancellationToken.None)); Assert.Equal("workspace_capacity", error.Code);
    }
    [Fact]
    public async Task Readiness_and_process_health_are_public_and_sanitized()
    {
        var c = f.NewClient(); var ready = await c.Http.GetAsync("/health/ready"); Assert.Equal(HttpStatusCode.OK, ready.StatusCode); Assert.DoesNotContain("mongodb", await ready.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await c.Http.GetAsync("/health/live")).StatusCode);
    }
}
