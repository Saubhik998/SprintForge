using MongoDB.Bson;
using MongoDB.Bson.Serialization;
using MongoDB.Bson.Serialization.Conventions;
using MongoDB.Bson.Serialization.Serializers;
using MongoDB.Driver;
using SprintForge.Application;
using SprintForge.Domain;
namespace SprintForge.Infrastructure;

public sealed class MongoStore : IStore
{
    private readonly IMongoDatabase db;
    private readonly IMongoCollection<User> users;
    private readonly IMongoCollection<Session> sessions;
    private readonly IMongoCollection<Workspace> workspaces;
    static MongoStore()
    {
        ConventionRegistry.Register("camelCase", new ConventionPack { new CamelCaseElementNameConvention() }, t => t.Namespace == "SprintForge.Domain");
        BsonClassMap.RegisterClassMap<User>(m => { m.AutoMap(); m.MapIdMember(x => x.Id).SetSerializer(new StringSerializer(BsonType.ObjectId)); });
        BsonClassMap.RegisterClassMap<Session>(m => { m.AutoMap(); m.MapIdMember(x => x.Id).SetSerializer(new StringSerializer(BsonType.ObjectId)); });
        BsonClassMap.RegisterClassMap<Workspace>(m => { m.AutoMap(); m.MapIdMember(x => x.Id).SetSerializer(new StringSerializer(BsonType.ObjectId)); });
    }
    public MongoStore(string connection, string database)
    {
        var settings = MongoClientSettings.FromConnectionString(connection);
        settings.ServerSelectionTimeout = TimeSpan.FromSeconds(3);
        settings.ConnectTimeout = TimeSpan.FromSeconds(3);
        db = new MongoClient(settings).GetDatabase(database);
        users = db.GetCollection<User>("users"); sessions = db.GetCollection<Session>("sessions"); workspaces = db.GetCollection<Workspace>("workspaces");
    }
    public async Task Initialize(CancellationToken ct)
    {
        await users.Indexes.CreateOneAsync(new CreateIndexModel<User>(Builders<User>.IndexKeys.Ascending(u => u.EmailNormalized), new CreateIndexOptions { Unique = true, Name = "ux_user_email" }), cancellationToken: ct);
        await sessions.Indexes.CreateManyAsync([
            new(Builders<Session>.IndexKeys.Ascending(s => s.TokenHash), new CreateIndexOptions { Unique = true, Name = "ux_session_token" }),
            new(Builders<Session>.IndexKeys.Ascending(s => s.ExpiresAt), new CreateIndexOptions { ExpireAfter = TimeSpan.Zero, Name = "ttl_session" }),
            new(Builders<Session>.IndexKeys.Ascending(s => s.UserId), new CreateIndexOptions { Name = "ix_session_user" })], ct);
        await workspaces.Indexes.CreateOneAsync(new CreateIndexModel<Workspace>(Builders<Workspace>.IndexKeys.Ascending("members.userId").Ascending(w => w.Archived), new CreateIndexOptions { Name = "ix_workspace_members" }), cancellationToken: ct);
    }
    public string NewId() => ObjectId.GenerateNewId().ToString();
    public Task<User?> UserByEmail(string email, CancellationToken ct) => users.Find(u => u.EmailNormalized == email).FirstOrDefaultAsync(ct)!;
    public Task<User?> UserById(string id, CancellationToken ct) => users.Find(u => u.Id == id).FirstOrDefaultAsync(ct)!;
    public Task<List<User>> Users(IEnumerable<string> ids, CancellationToken ct) => users.Find(Builders<User>.Filter.In(u => u.Id, ids)).ToListAsync(ct);
    public async Task AddUser(User user, CancellationToken ct)
    {
        try { await users.InsertOneAsync(user, cancellationToken: ct); }
        catch (MongoWriteException e) when (e.WriteError.Category == ServerErrorCategory.DuplicateKey) { throw new DomainError(409, "email_exists", "An account with this email already exists."); }
    }
    public Task AddSession(Session session, CancellationToken ct) => sessions.InsertOneAsync(session, cancellationToken: ct);
    public Task<Session?> SessionByHash(string hash, CancellationToken ct) => sessions.Find(s => s.TokenHash == hash && s.ExpiresAt > DateTime.UtcNow).FirstOrDefaultAsync(ct)!;
    public Task DeleteSession(string hash, CancellationToken ct) => sessions.DeleteOneAsync(s => s.TokenHash == hash, ct);
    public Task<List<Workspace>> Workspaces(string actor, CancellationToken ct) => workspaces.Find(w => !w.Archived && w.Members.Any(m => m.UserId == actor)).SortByDescending(w => w.UpdatedAt).ToListAsync(ct);
    public Task<Workspace?> Workspace(string id, CancellationToken ct)
    {
        if (!ObjectId.TryParse(id, out _)) throw new DomainError(400, "invalid_id", "Invalid workspace ID.");
        return workspaces.Find(w => w.Id == id).FirstOrDefaultAsync(ct)!;
    }
    public Task AddWorkspace(Workspace workspace, CancellationToken ct) => workspaces.InsertOneAsync(workspace, cancellationToken: ct);
    public async Task<bool> Replace(Workspace workspace, long expectedVersion, string actor, string role, string? inviteHash, CancellationToken ct)
    {
        if (workspace.ToBson().Length > 12 * 1024 * 1024) throw new DomainError(422, "workspace_capacity", "Workspace has reached its 12 MiB capacity.");
        var f = Builders<Workspace>.Filter;
        var filter = f.Eq(w => w.Id, workspace.Id) & f.Eq(w => w.Version, expectedVersion) & f.Eq(w => w.Archived, false);
        // Version and authority share a write filter, preventing a revocation from being overwritten.
        filter &= inviteHash == null
            ? f.ElemMatch(w => w.Members, m => m.UserId == actor && m.Role == role)
            : f.ElemMatch(w => w.Invites, i => i.TokenHash == inviteHash && i.ConsumedAt == null && i.RevokedAt == null && i.ExpiresAt > DateTime.UtcNow);
        var result = await workspaces.ReplaceOneAsync(filter, workspace, cancellationToken: ct);
        return result.MatchedCount == 1;
    }
    public async Task Ping(CancellationToken ct) => await db.RunCommandAsync<BsonDocument>(new BsonDocument("ping", 1), cancellationToken: ct);
}
